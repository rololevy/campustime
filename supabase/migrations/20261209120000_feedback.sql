-- =============================================================================
-- CampusTime · Comentarios sobre la plataforma (beta)
--
-- Cualquier persona con cuenta manda comentarios (algo no funciona, una idea u
-- otra cosa). El equipo los lee en /admin/comentarios, les cambia el estado y
-- puede responder: la respuesta le llega por mail y la ve en la app, sin que el
-- equipo vea su email. Si se borra la cuenta, el comentario queda sin
-- identificación (como los reportes).
-- =============================================================================

create type public.feedback_kind as enum ('problem', 'idea', 'other');
create type public.feedback_status as enum ('new', 'seen', 'done');

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  kind public.feedback_kind not null,
  body text not null check (char_length(body) between 5 and 2000),
  -- Pantalla desde la que se mandó (solo la ruta, sin parámetros).
  page text check (char_length(page) <= 200 and page ~ '^/([A-Za-z0-9_.-][A-Za-z0-9/_.-]*)?$'),
  status public.feedback_status not null default 'new',
  reply text check (char_length(reply) between 1 and 2000),
  replied_at timestamptz,
  replied_by uuid references public.profiles (id) on delete set null,
  -- clock_timestamp: el orden se respeta aunque se manden dos en la misma transacción.
  created_at timestamptz not null default clock_timestamp()
);

comment on table public.feedback is 'Comentarios de las personas sobre la plataforma y respuestas del equipo.';

create index feedback_user_idx on public.feedback (user_id, created_at desc);
create index feedback_status_idx on public.feedback (status, created_at desc);
create index feedback_replied_by_idx on public.feedback (replied_by);

-- Sin políticas: se lee y se escribe solo con las funciones de abajo.
alter table public.feedback enable row level security;
revoke all on public.feedback from anon, authenticated;
grant all on public.feedback to service_role;

-- -----------------------------------------------------------------------------
-- Personas
-- -----------------------------------------------------------------------------

create or replace function public.send_feedback(p_kind public.feedback_kind, p_body text, p_page text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_page text := nullif(btrim(p_page), '');
  v_id uuid;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if char_length(v_body) < 5 then
    raise exception 'too_short';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'too_long';
  end if;
  -- La pantalla es solo contexto: si no tiene la forma esperada, se descarta.
  if v_page is not null and (char_length(v_page) > 200 or v_page !~ '^/([A-Za-z0-9_.-][A-Za-z0-9/_.-]*)?$') then
    v_page := null;
  end if;
  if (select count(*) from public.feedback f where f.user_id = v_me and f.created_at > now() - interval '24 hours') >= 10 then
    raise exception 'rate_limited';
  end if;

  insert into public.feedback (user_id, kind, body, page)
  values (v_me, p_kind, v_body, v_page)
  returning id into v_id;
  return v_id;
end;
$$;

-- Lo que mandó la persona, con la respuesta del equipo (sin decir quién respondió).
create or replace function public.my_feedback()
returns table (
  id uuid,
  created_at timestamptz,
  kind public.feedback_kind,
  body text,
  status public.feedback_status,
  reply text,
  replied_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.created_at, f.kind, f.body, f.status, f.reply, f.replied_at
  from public.feedback f
  where f.user_id = auth.uid()
  order by f.created_at desc
  limit 50
$$;

-- -----------------------------------------------------------------------------
-- Equipo
-- -----------------------------------------------------------------------------

create or replace function public.admin_list_feedback(p_status public.feedback_status default 'new', p_limit integer default 100)
returns table (
  id uuid,
  created_at timestamptz,
  kind public.feedback_kind,
  body text,
  page text,
  status public.feedback_status,
  reply text,
  replied_at timestamptz,
  user_id uuid,
  display_name text,
  replier_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_staff();
  return query
  select f.id, f.created_at, f.kind, f.body, f.page, f.status, f.reply, f.replied_at, f.user_id,
         coalesce(nullif(btrim(p.display_name), ''), case when f.user_id is null then 'Cuenta borrada' else 'Sin nombre' end),
         r.display_name
  from public.feedback f
  left join public.profiles p on p.id = f.user_id
  left join public.profiles r on r.id = f.replied_by
  where p_status is null or f.status = p_status
  order by f.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

-- Cambia el estado y, opcionalmente, responde. Devuelve a quién avisar por
-- mail (solo si hubo respuesta y la cuenta existe) y el comentario original.
create or replace function public.admin_update_feedback(p_id uuid, p_status public.feedback_status, p_reply text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_staff();
  v_reply text := nullif(btrim(p_reply), '');
  v_user uuid;
  v_body text;
begin
  if v_reply is not null and char_length(v_reply) > 2000 then
    raise exception 'too_long';
  end if;

  update public.feedback f
     set status = p_status,
         reply = coalesce(v_reply, f.reply),
         replied_at = case when v_reply is null then f.replied_at else now() end,
         replied_by = case when v_reply is null then f.replied_by else v_me end
   where f.id = p_id
  returning f.user_id, f.body into v_user, v_body;
  if not found then
    raise exception 'not_found';
  end if;
  if v_reply is not null and v_user is null then
    raise exception 'invalid_target';
  end if;

  if v_reply is not null then
    perform private.audit(v_me, 'feedback_replied', 'feedback', p_id, '{}'::jsonb);
  end if;
  return jsonb_build_object('notify', case when v_reply is null then null else v_user end, 'body', v_body);
end;
$$;

-- Resumen del panel: se agregan los comentarios nuevos.
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_staff();
  return jsonb_build_object(
    'people', (select count(*) from public.profiles),
    'accredited', (select count(distinct a.user_id) from public.affiliations a join public.profiles p on p.id = a.user_id
                    where a.status = 'active' and p.suspended_at is null),
    'suspended', (select count(*) from public.profiles where suspended_at is not null),
    'waitlist', (select count(*) from public.waitlist_entries),
    'teachers', (select count(distinct user_id) from public.user_skills where direction = 'teach'),
    'sessions_open', (select count(*) from public.sessions where status in ('requested', 'accepted')),
    'sessions_completed', (select count(*) from public.sessions where status = 'completed'),
    'sessions_completed_30d', (select count(*) from public.sessions where status = 'completed' and completed_at > now() - interval '30 days'),
    'hours_taught', (select coalesce(sum(duration_minutes), 0) / 60.0 from public.sessions where status = 'completed'),
    'disputes_open', (select count(*) from public.sessions where status = 'disputed'),
    'reports_open', (select count(*) from public.reports where status = 'open'),
    'domains_pending', (select count(distinct domain) from public.domain_requests where status = 'pending'),
    'feedback_new', (select count(*) from public.feedback where status = 'new'),
    'messages_7d', (select count(*) from public.messages where created_at > now() - interval '7 days'),
    'credits_in_users', (select coalesce(sum(balance_minutes), 0) from public.credit_accounts where kind = 'user'),
    'community_fund', (select coalesce(sum(balance_minutes), 0) from public.credit_accounts where kind = 'community_fund')
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Descarga de datos: suma los comentarios. La función anterior pasa al esquema
-- privado y la pública agrega lo nuevo encima.
-- -----------------------------------------------------------------------------

alter function public.export_my_data() set schema private;
revoke all on function private.export_my_data() from public, anon, authenticated;

create or replace function public.export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return private.export_my_data() || jsonb_build_object(
    'feedback', coalesce((
      select jsonb_agg(jsonb_build_object('kind', f.kind, 'body', f.body, 'page', f.page, 'status', f.status,
                                          'reply', f.reply, 'created_at', f.created_at, 'replied_at', f.replied_at)
                       order by f.created_at)
      from public.feedback f where f.user_id = auth.uid()
    ), '[]'::jsonb)
  );
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.send_feedback(public.feedback_kind, text, text)',
    'public.my_feedback()',
    'public.admin_list_feedback(public.feedback_status, integer)',
    'public.admin_update_feedback(uuid, public.feedback_status, text)',
    'public.admin_overview()',
    'public.export_my_data()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;
