-- =============================================================================
-- CampusTime · Reportes y bloqueos
--
-- Bloqueos (en las dos direcciones):
-- * No se ven en la búsqueda; si te bloquearon, el perfil no existe para vos.
-- * No pueden pedirse clases, escribirse ni regalarse créditos (triggers, así
--   lo cubre cualquier camino).
-- * Al bloquear se cancelan las clases futuras pendientes entre las dos
--   personas y se devuelven las reservas.
--
-- Reportes:
-- * Desde un perfil, un mensaje o una reseña. Se valida que lo reportado sea
--   de esa persona y se guarda una copia del contenido como evidencia.
-- * Solo los ve moderación (service_role). Tope de reportes por día.
-- =============================================================================

insert into private.settings (key, value) values
  ('reports_max_per_day', 10);

-- -----------------------------------------------------------------------------
-- Bloqueos
-- -----------------------------------------------------------------------------

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

comment on table public.blocks is 'Personas bloqueadas. El bloqueo aplica en las dos direcciones.';

create index blocks_blocked_idx on public.blocks (blocked_id);

-- ¿Hay un bloqueo entre las dos personas (en cualquier dirección)?
create or replace function private.is_blocked_between(p_one uuid, p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks b
    where (b.blocker_id = p_one and b.blocked_id = p_other)
       or (b.blocker_id = p_other and b.blocked_id = p_one)
  )
$$;

create or replace function public.block_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_session record;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = v_me or not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'invalid_target';
  end if;

  insert into public.blocks (blocker_id, blocked_id) values (v_me, p_user_id)
  on conflict do nothing;

  -- Las clases futuras pendientes entre las dos personas se cancelan.
  for v_session in
    select s.id from public.sessions s
    where s.status in ('requested', 'accepted')
      and s.starts_at > now()
      and ((s.teacher_id = v_me and s.learner_id = p_user_id) or (s.teacher_id = p_user_id and s.learner_id = v_me))
  loop
    perform private.refund_session(v_session.id, 'cancelled');
    update public.sessions set cancelled_at = now(), cancelled_by = v_me where id = v_session.id;
  end loop;
end;
$$;

create or replace function public.unblock_user(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = p_user_id
$$;

-- Personas que bloqueé (para poder desbloquearlas).
create or replace function public.list_blocked()
returns table (user_id uuid, display_name text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.blocked_id, coalesce(p.display_name, ''), b.created_at
  from public.blocks b
  left join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid()
  order by b.created_at desc
$$;

-- Triggers: con un bloqueo no se pueden pedir clases, escribir ni regalar créditos.
create or replace function private.forbid_blocked_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_blocked_between(new.teacher_id, new.learner_id) then
    raise exception 'blocked';
  end if;
  return new;
end;
$$;

create trigger sessions_forbid_blocked
  before insert on public.sessions
  for each row execute function private.forbid_blocked_session();

create or replace function private.forbid_blocked_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_other uuid;
begin
  select case when c.user_a = new.sender_id then c.user_b else c.user_a end into v_other
  from public.conversations c where c.id = new.conversation_id;
  if private.is_blocked_between(new.sender_id, v_other) then
    raise exception 'blocked';
  end if;
  return new;
end;
$$;

create trigger messages_forbid_blocked
  before insert on public.messages
  for each row execute function private.forbid_blocked_message();

create or replace function private.forbid_blocked_donation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'donation' and private.is_blocked_between(
    (select a.owner_id from public.credit_accounts a where a.id = new.from_account),
    (select a.owner_id from public.credit_accounts a where a.id = new.to_account)
  ) then
    raise exception 'blocked';
  end if;
  return new;
end;
$$;

create trigger credit_movements_forbid_blocked_donation
  before insert on public.credit_movements
  for each row execute function private.forbid_blocked_donation();

-- -----------------------------------------------------------------------------
-- Reportes
-- -----------------------------------------------------------------------------

create type public.report_context as enum ('profile', 'message', 'review', 'session');
create type public.report_reason as enum ('spam', 'harassment', 'inappropriate', 'academic_dishonesty', 'fraud', 'other');
create type public.report_status as enum ('open', 'resolved', 'dismissed');

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  reported_id uuid references public.profiles (id) on delete set null,
  context public.report_context not null,
  context_id uuid,
  reason public.report_reason not null,
  details text check (char_length(details) <= 1000),
  -- Copia del mensaje o la reseña reportada (evidencia aunque después se borre).
  content_snapshot text check (char_length(content_snapshot) <= 2000),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution_note text check (char_length(resolution_note) <= 1000),
  check ((context = 'profile') = (context_id is null))
);

comment on table public.reports is 'Reportes de personas, mensajes o reseñas. Solo los ve moderación.';

create index reports_open_idx on public.reports (created_at desc) where status = 'open';
create index reports_reporter_idx on public.reports (reporter_id, created_at desc);
create index reports_reported_idx on public.reports (reported_id);

create or replace function public.report_user(
  p_user_id uuid,
  p_context public.report_context,
  p_context_id uuid,
  p_reason public.report_reason,
  p_details text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
  v_snapshot text;
  v_id uuid;
begin
  if v_me is null or not private.is_accredited(v_me) then
    raise exception 'not_accredited' using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = v_me or not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'invalid_target';
  end if;
  if char_length(v_details) > 1000 then
    raise exception 'details_too_long';
  end if;
  if p_reason = 'other' and v_details is null then
    raise exception 'details_required';
  end if;

  -- Lo reportado tiene que ser de esa persona y visible para quien reporta.
  case p_context
    when 'profile' then
      if p_context_id is not null then
        raise exception 'invalid_context';
      end if;
    when 'message' then
      select m.body into v_snapshot
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      where m.id = p_context_id and m.sender_id = p_user_id and v_me in (c.user_a, c.user_b);
      if not found then
        raise exception 'invalid_context';
      end if;
    when 'review' then
      select coalesce(r.comment, '') || ' (' || r.rating || '/5)' into v_snapshot
      from public.reviews r
      where r.id = p_context_id
        and r.reviewer_id = p_user_id
        and (r.reviewee_id = v_me or private.review_is_public(r.published_at, r.session_id));
      if not found then
        raise exception 'invalid_context';
      end if;
    when 'session' then
      if not exists (
        select 1 from public.sessions s
        where s.id = p_context_id and v_me in (s.teacher_id, s.learner_id) and p_user_id in (s.teacher_id, s.learner_id)
      ) then
        raise exception 'invalid_context';
      end if;
  end case;

  if exists (
    select 1 from public.reports r
    where r.reporter_id = v_me and r.reported_id = p_user_id and r.status = 'open'
      and r.context = p_context and r.context_id is not distinct from p_context_id
  ) then
    raise exception 'already_reported';
  end if;
  if (select count(*) from public.reports r where r.reporter_id = v_me and r.created_at > now() - interval '1 day')
     >= private.setting('reports_max_per_day') then
    raise exception 'rate_limited';
  end if;

  insert into public.reports (reporter_id, reported_id, context, context_id, reason, details, content_snapshot)
  values (v_me, p_user_id, p_context, p_context_id, p_reason, v_details, left(v_snapshot, 2000))
  returning id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Búsqueda y ficha: respetan los bloqueos
-- -----------------------------------------------------------------------------

create or replace function public.get_member(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_result jsonb;
begin
  if v_me is null or not private.is_accredited(v_me) then
    raise exception 'not_accredited';
  end if;
  -- Si esa persona me bloqueó, para mí no existe.
  if not private.is_accredited(p_user_id)
     or exists (select 1 from public.blocks b where b.blocker_id = p_user_id and b.blocked_id = v_me) then
    return null;
  end if;

  select jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'bio', p.bio,
    'role_type', p.role_type,
    'institution', m.institution,
    'campus', m.campus,
    'teaches', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'level', us.level, 'description', us.description)
                       order by s.name)
      from public.user_skills us
      join public.skills s on s.id = us.skill_id and s.status <> 'merged'
      where us.user_id = p.id and us.direction = 'teach'
    ), '[]'::jsonb),
    'learns', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name)
      from public.user_skills us
      join public.skills s on s.id = us.skill_id and s.status <> 'merged'
      where us.user_id = p.id and us.direction = 'learn'
    ), '[]'::jsonb),
    'availability', coalesce((
      select jsonb_agg(jsonb_build_object('weekday', a.weekday, 'start', left(a.start_time::text, 5), 'end', left(a.end_time::text, 5))
                       order by a.weekday, a.start_time)
      from public.availability_slots a
      where a.user_id = p.id
    ), '[]'::jsonb),
    'sessions_given', (
      select count(*) from public.sessions se where se.teacher_id = p.id and se.status = 'completed'
    ),
    'rating', tr.rating,
    'reviews', tr.reviews,
    'blocked_by_me', exists (select 1 from public.blocks b where b.blocker_id = v_me and b.blocked_id = p.id)
  )
  into v_result
  from public.profiles p
  left join lateral private.main_affiliation(p.id) m on true
  left join lateral private.teacher_rating(p.id) tr on true
  where p.id = p_user_id;

  return v_result;
end;
$$;

create or replace function public.find_teachers(p_skill_id uuid default null, p_limit integer default 20)
returns table (
  user_id uuid,
  display_name text,
  role_type public.member_role,
  institution text,
  campus text,
  skills jsonb,       -- [{id, name, level}] que enseña y buscás
  reciprocal text[],  -- lo que quiere aprender y vos enseñás
  same_campus boolean,
  same_institution boolean,
  has_availability boolean,
  sessions_given integer,
  rating numeric,     -- promedio de reseñas públicas como docente (null si no tiene)
  reviews integer,
  score integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not private.is_accredited(v_me) then
    raise exception 'not_accredited';
  end if;

  return query
  with wanted as (
    select p_skill_id as skill_id
    where p_skill_id is not null
    union
    select us.skill_id
    from public.user_skills us
    where p_skill_id is null and us.user_id = v_me and us.direction = 'learn'
  ),
  candidates as (
    select t.user_id as id,
           jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'level', t.level) order by s.name) as skills,
           count(*)::integer as matched
    from public.user_skills t
    join wanted w on w.skill_id = t.skill_id
    join public.skills s on s.id = t.skill_id and s.status <> 'merged'
    where t.direction = 'teach'
      and t.user_id <> v_me
      and private.is_accredited(t.user_id)
      and not private.is_blocked_between(v_me, t.user_id)
    group by t.user_id
  ),
  enriched as (
    select c.id, c.skills, c.matched, p.display_name, p.role_type, tr.rating, tr.reviews,
           coalesce((
             select array_agg(s.name order by s.name)
             from public.user_skills l
             join public.user_skills mine
               on mine.skill_id = l.skill_id and mine.user_id = v_me and mine.direction = 'teach'
             join public.skills s on s.id = l.skill_id
             where l.user_id = c.id and l.direction = 'learn'
           ), '{}') as reciprocal,
           exists (
             select 1
             from public.affiliations a
             join public.affiliations b on b.campus_id = a.campus_id
             where a.user_id = v_me and a.status = 'active' and b.user_id = c.id and b.status = 'active'
           ) as same_campus,
           exists (
             select 1
             from public.affiliations a
             join public.affiliations b on b.institution_id = a.institution_id
             where a.user_id = v_me and a.status = 'active' and b.user_id = c.id and b.status = 'active'
           ) as same_institution,
           exists (select 1 from public.availability_slots sl where sl.user_id = c.id) as has_availability,
           (select count(*)::integer from public.sessions se where se.teacher_id = c.id and se.status = 'completed') as sessions_given
    from candidates c
    join public.profiles p on p.id = c.id
    left join lateral private.teacher_rating(c.id) tr on true
  ),
  scored as (
    select e.*,
           (e.matched * private.setting('match_weight_skill')
             + case
                 when e.same_campus then private.setting('match_weight_same_campus')
                 when e.same_institution then private.setting('match_weight_same_institution')
                 else 0
               end
             + case when cardinality(e.reciprocal) > 0 then private.setting('match_weight_reciprocal') else 0 end
             + case when e.has_availability then private.setting('match_weight_availability') else 0 end
             + least(e.sessions_given, private.setting('match_max_experience_points'))
             + case
                 when e.reviews > 0 then least(greatest(round(e.rating)::integer - 3, 0), 2) * private.setting('match_weight_rating')
                 else 0
               end
           )::integer as score
    from enriched e
  )
  select sc.id, sc.display_name, sc.role_type, m.institution, m.campus, sc.skills, sc.reciprocal,
         sc.same_campus, sc.same_institution, sc.has_availability, sc.sessions_given, sc.rating, sc.reviews, sc.score
  from scored sc
  left join lateral private.main_affiliation(sc.id) m on true
  order by sc.score desc, sc.sessions_given desc, sc.display_name, sc.id
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

drop function public.list_member_reviews(uuid, integer);

-- Reseñas públicas: ahora incluyen quién la escribió (para poder reportarla).
create function public.list_member_reviews(p_user_id uuid, p_limit integer default 20)
returns table (
  id uuid,
  reviewer_id uuid,
  rating smallint,
  comment text,
  created_at timestamptz,
  reviewee_role text,
  reviewer_name text,
  skill_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not private.is_accredited(v_me) then
    raise exception 'not_accredited';
  end if;
  if p_user_id <> v_me and not private.is_accredited(p_user_id) then
    return;
  end if;

  return query
  select r.id, r.reviewer_id, r.rating, r.comment, r.created_at, r.reviewee_role, coalesce(p.display_name, ''), s.name
  from public.reviews r
  join public.sessions se on se.id = r.session_id
  join public.skills s on s.id = se.skill_id
  left join public.profiles p on p.id = r.reviewer_id
  where r.reviewee_id = p_user_id
    and private.review_is_public(r.published_at, r.session_id)
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

-- -----------------------------------------------------------------------------
-- Permisos
-- -----------------------------------------------------------------------------

alter table public.blocks enable row level security;
alter table public.reports enable row level security;

revoke all on public.blocks, public.reports from public, anon, authenticated;
grant select on public.blocks to authenticated;
grant all on public.blocks, public.reports to service_role;

-- Cada persona ve a quién bloqueó (nunca quién la bloqueó). Los reportes no se leen desde la app.
create policy "Cada persona ve sus bloqueos"
  on public.blocks for select to authenticated
  using (blocker_id = (select auth.uid()));

revoke all on function private.is_blocked_between(uuid, uuid) from public;
revoke all on function private.forbid_blocked_session() from public;
revoke all on function private.forbid_blocked_message() from public;
revoke all on function private.forbid_blocked_donation() from public;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.block_user(uuid)',
    'public.unblock_user(uuid)',
    'public.list_blocked()',
    'public.list_member_reviews(uuid, integer)',
    'public.report_user(uuid, public.report_context, uuid, public.report_reason, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;
