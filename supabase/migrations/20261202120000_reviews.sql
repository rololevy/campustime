-- =============================================================================
-- CampusTime · Reseñas doble ciego
--
-- * Solo sobre sesiones completadas, una por persona y sesión, dentro de los
--   7 días posteriores a que se completó.
-- * Doble ciego: una reseña se publica cuando las dos personas calificaron, o
--   cuando vence el plazo. Antes, solo la ve quien la escribió.
-- * La calificación como docente (reseñas de quienes aprendieron) se muestra en
--   el perfil y en la búsqueda, y suma puntos al match.
-- =============================================================================

insert into private.settings (key, value) values
  ('review_window_days', 7),
  ('match_weight_rating', 1); -- por cada estrella del promedio por encima de 3 (máx. 2 estrellas)

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  reviewee_id uuid not null references public.profiles (id) on delete cascade,
  -- Rol de la persona calificada en esa sesión.
  reviewee_role text not null check (reviewee_role in ('teacher', 'learner')),
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (session_id, reviewer_id),
  check (reviewer_id <> reviewee_id)
);

comment on table public.reviews is
  'Reseñas de sesiones completadas. Doble ciego: se publican cuando califican las dos personas o al vencer el plazo.';

create index reviews_reviewee_idx on public.reviews (reviewee_id, reviewee_role, created_at desc);

-- ¿Ya es pública? (las dos calificaron, o venció el plazo para calificar)
create or replace function private.review_is_public(p_published_at timestamptz, p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_published_at is not null
      or exists (
        select 1 from public.sessions s
        where s.id = p_session_id
          and s.completed_at + make_interval(days => private.setting('review_window_days')) <= now()
      )
$$;

-- Promedio y cantidad de reseñas públicas como docente.
create or replace function private.teacher_rating(p_user_id uuid)
returns table (rating numeric, reviews integer)
language sql
stable
security definer
set search_path = ''
as $$
  select round(avg(r.rating), 1), count(*)::integer
  from public.reviews r
  where r.reviewee_id = p_user_id
    and r.reviewee_role = 'teacher'
    and private.review_is_public(r.published_at, r.session_id)
$$;

revoke all on function private.review_is_public(timestamptz, uuid) from public;
revoke all on function private.teacher_rating(uuid) from public;

-- -----------------------------------------------------------------------------
-- Calificar
-- -----------------------------------------------------------------------------

create or replace function public.submit_review(p_session_id uuid, p_rating integer, p_comment text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_session public.sessions%rowtype;
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
begin
  select * into v_session from public.sessions where id = p_session_id for update;
  if not found or v_me is null or v_me not in (v_session.teacher_id, v_session.learner_id) then
    raise exception 'session_not_found' using errcode = '42501';
  end if;
  if v_session.status <> 'completed' then
    raise exception 'invalid_state';
  end if;
  if v_session.completed_at + make_interval(days => private.setting('review_window_days')) <= now() then
    raise exception 'review_closed';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'invalid_rating';
  end if;
  if char_length(v_comment) > 500 then
    raise exception 'comment_too_long';
  end if;
  if exists (select 1 from public.reviews r where r.session_id = p_session_id and r.reviewer_id = v_me) then
    raise exception 'already_reviewed';
  end if;

  insert into public.reviews (session_id, reviewer_id, reviewee_id, reviewee_role, rating, comment)
  values (
    p_session_id,
    v_me,
    case when v_me = v_session.teacher_id then v_session.learner_id else v_session.teacher_id end,
    case when v_me = v_session.teacher_id then 'learner' else 'teacher' end,
    p_rating,
    v_comment
  );

  -- Si la otra persona ya calificó, se publican las dos.
  update public.reviews set published_at = now()
   where session_id = p_session_id
     and published_at is null
     and (select count(*) from public.reviews r2 where r2.session_id = p_session_id) = 2;
end;
$$;

-- Reseñas públicas sobre una persona (como docente y como estudiante).
create or replace function public.list_member_reviews(p_user_id uuid, p_limit integer default 20)
returns table (
  id uuid,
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
  select r.id, r.rating, r.comment, r.created_at, r.reviewee_role, coalesce(p.display_name, ''), s.name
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
-- La calificación como docente en la ficha y en la búsqueda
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
  if not private.is_accredited(p_user_id) then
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
    'reviews', tr.reviews
  )
  into v_result
  from public.profiles p
  left join lateral private.main_affiliation(p.id) m on true
  left join lateral private.teacher_rating(p.id) tr on true
  where p.id = p_user_id;

  return v_result;
end;
$$;

drop function public.find_teachers(uuid, integer);

create function public.find_teachers(p_skill_id uuid default null, p_limit integer default 20)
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

-- -----------------------------------------------------------------------------
-- Permisos
-- -----------------------------------------------------------------------------

alter table public.reviews enable row level security;

revoke all on public.reviews from public, anon, authenticated;
grant select on public.reviews to authenticated;
grant all on public.reviews to service_role;

-- Cada persona ve las reseñas que escribió; las públicas sobre otras se leen con list_member_reviews.
create policy "Cada persona ve sus reseñas"
  on public.reviews for select to authenticated
  using (reviewer_id = (select auth.uid()));

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.submit_review(uuid, integer, text)',
    'public.list_member_reviews(uuid, integer)',
    'public.find_teachers(uuid, integer)',
    'public.get_member(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;
