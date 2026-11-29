-- =============================================================================
-- CampusTime · Chat entre personas
--
-- * Una conversación por par de personas. Se abre sola con el primer pedido de
--   clase entre ellas (no hay mensajes "en frío").
-- * Solo participan las dos personas; para escribir, ambas tienen que estar
--   acreditadas (una cuenta suspendida no puede escribir ni recibir).
-- * Los mensajes se envían con send_message (topes por minuto y por día) y no
--   se editan ni se borran desde la app.
-- * Cada persona marca hasta cuándo leyó; con eso se calculan los no leídos.
-- * Realtime: la tabla messages se publica para que el chat abierto se
--   actualice al instante (RLS limita los eventos a quienes participan).
-- =============================================================================

insert into private.settings (key, value) values
  ('message_max_per_minute', 20),
  ('message_max_per_day', 300);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  user_a_read_at timestamptz,
  user_b_read_at timestamptz,
  check (user_a < user_b),
  unique (user_a, user_b)
);

comment on table public.conversations is
  'Chat entre dos personas (user_a < user_b). Se abre con el primer pedido de clase entre ellas.';

create index conversations_user_b_idx on public.conversations (user_b);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  -- clock_timestamp: orden estricto aunque haya varios mensajes en una transacción.
  created_at timestamptz not null default clock_timestamp()
);

comment on table public.messages is 'Mensajes del chat. Solo se crean con send_message.';

create index messages_conversation_idx on public.messages (conversation_id, created_at desc);
create index messages_sender_idx on public.messages (sender_id, created_at desc);

-- ¿Quien consulta participa de la conversación? (se usa en la política de messages)
create or replace function private.is_participant(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id and auth.uid() in (c.user_a, c.user_b)
  )
$$;

-- Abre (o devuelve) la conversación entre dos personas.
create or replace function private.ensure_conversation(p_one uuid, p_other uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.conversations (user_a, user_b)
  values (least(p_one, p_other), greatest(p_one, p_other))
  on conflict (user_a, user_b) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id from public.conversations
    where user_a = least(p_one, p_other) and user_b = greatest(p_one, p_other);
  end if;
  return v_id;
end;
$$;

create or replace function private.open_conversation_on_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.ensure_conversation(new.teacher_id, new.learner_id);
  return new;
end;
$$;

create trigger sessions_open_conversation
  after insert on public.sessions
  for each row execute function private.open_conversation_on_session();

-- Las sesiones que ya existían también abren su conversación.
select private.ensure_conversation(teacher_id, learner_id)
from (select distinct teacher_id, learner_id from public.sessions) s;

-- -----------------------------------------------------------------------------
-- Funciones para la app
-- -----------------------------------------------------------------------------

create or replace function public.send_message(p_conversation_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_conversation public.conversations%rowtype;
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  select * into v_conversation from public.conversations where id = p_conversation_id;
  if not found or v_me is null or v_me not in (v_conversation.user_a, v_conversation.user_b) then
    raise exception 'conversation_not_found' using errcode = '42501';
  end if;
  if not private.is_accredited(v_me) then
    raise exception 'not_accredited' using errcode = '42501';
  end if;
  if not private.is_accredited(case when v_me = v_conversation.user_a then v_conversation.user_b else v_conversation.user_a end) then
    raise exception 'recipient_unavailable';
  end if;
  if char_length(v_body) = 0 or char_length(v_body) > 2000 then
    raise exception 'invalid_body';
  end if;
  if (select count(*) from public.messages m where m.sender_id = v_me and m.created_at > now() - interval '1 minute')
       >= private.setting('message_max_per_minute')
     or (select count(*) from public.messages m where m.sender_id = v_me and m.created_at > now() - interval '1 day')
       >= private.setting('message_max_per_day') then
    raise exception 'rate_limited';
  end if;

  insert into public.messages (conversation_id, sender_id, body)
  values (p_conversation_id, v_me, v_body)
  returning id into v_id;

  -- Quien escribe ya leyó todo lo anterior.
  update public.conversations
     set last_message_at = clock_timestamp(),
         user_a_read_at = case when user_a = v_me then clock_timestamp() else user_a_read_at end,
         user_b_read_at = case when user_b = v_me then clock_timestamp() else user_b_read_at end
   where id = p_conversation_id;

  return v_id;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  update public.conversations
     set user_a_read_at = case when user_a = v_me then clock_timestamp() else user_a_read_at end,
         user_b_read_at = case when user_b = v_me then clock_timestamp() else user_b_read_at end
   where id = p_conversation_id and v_me in (user_a, user_b);
end;
$$;

-- Bandeja: una fila por conversación, la más reciente primero.
create or replace function public.list_conversations()
returns table (
  id uuid,
  other_id uuid,
  other_name text,
  last_body text,
  last_at timestamptz,
  last_from_me boolean,
  unread integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select c.id, c.created_at, c.last_message_at,
           case when c.user_a = auth.uid() then c.user_b else c.user_a end as other_id,
           case when c.user_a = auth.uid() then c.user_a_read_at else c.user_b_read_at end as read_at
    from public.conversations c
    where auth.uid() in (c.user_a, c.user_b)
  )
  select m.id, m.other_id, p.display_name, last.body, coalesce(last.created_at, m.created_at),
         coalesce(last.sender_id = auth.uid(), false),
         (select count(*)::integer from public.messages x
           where x.conversation_id = m.id
             and x.sender_id is distinct from auth.uid()
             and x.created_at > coalesce(m.read_at, '-infinity'::timestamptz))
  from mine m
  join public.profiles p on p.id = m.other_id
  left join lateral (
    select x.body, x.created_at, x.sender_id from public.messages x
    where x.conversation_id = m.id
    order by x.created_at desc
    limit 1
  ) last on true
  order by coalesce(m.last_message_at, m.created_at) desc
  limit 100
$$;

-- Total de mensajes sin leer (para el aviso del menú).
create or replace function public.unread_messages_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.conversations c
  join public.messages x on x.conversation_id = c.id
  where auth.uid() in (c.user_a, c.user_b)
    and x.sender_id is distinct from auth.uid()
    and x.created_at > coalesce(case when c.user_a = auth.uid() then c.user_a_read_at else c.user_b_read_at end, '-infinity'::timestamptz)
$$;

-- -----------------------------------------------------------------------------
-- Permisos
-- -----------------------------------------------------------------------------

alter table public.conversations enable row level security;
alter table public.messages enable row level security;

revoke all on public.conversations, public.messages from public, anon, authenticated;
grant select on public.conversations, public.messages to authenticated;
grant all on public.conversations, public.messages to service_role;

create policy "Participantes ven su conversación"
  on public.conversations for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));

create policy "Participantes ven los mensajes"
  on public.messages for select to authenticated
  using (private.is_participant(conversation_id));

revoke all on function private.is_participant(uuid) from public;
grant execute on function private.is_participant(uuid) to authenticated;
revoke all on function private.ensure_conversation(uuid, uuid) from public;
revoke all on function private.open_conversation_on_session() from public;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.send_message(uuid, text)',
    'public.mark_conversation_read(uuid)',
    'public.list_conversations()',
    'public.unread_messages_count()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;

-- Realtime (solo existe en Supabase; en los tests con PGlite se saltea).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;
