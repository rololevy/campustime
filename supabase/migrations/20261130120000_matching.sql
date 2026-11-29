-- =============================================================================
-- CampusTime · Búsqueda de quién enseña y sugerencias de match
--
-- * Solo personas acreditadas buscan y aparecen en los resultados (las
--   suspendidas quedan afuera porque dejan de estar acreditadas).
-- * El puntaje se arma con motivos visibles: enseña lo que buscás (requisito),
--   misma sede o universidad, match recíproco, horarios cargados y sesiones
--   dadas. Los pesos viven en private.settings.
-- * Nunca se devuelve el email; la universidad y la sede salen de la afiliación
--   activa más antigua.
-- * Pendiente para la Fase 3: excluir personas bloqueadas.
-- =============================================================================

insert into private.settings (key, value) values
  ('match_weight_skill', 4),            -- por cada habilidad buscada que la persona enseña
  ('match_weight_same_campus', 3),
  ('match_weight_same_institution', 2), -- si no es la misma sede
  ('match_weight_reciprocal', 3),       -- quiere aprender algo que vos enseñás
  ('match_weight_availability', 2),     -- cargó horarios (si no, no se le puede pedir clase)
  ('match_max_experience_points', 3);   -- 1 punto por sesión dada, hasta este tope

-- Universidad y sede para mostrar: la afiliación activa más antigua.
create or replace function private.main_affiliation(p_user_id uuid)
returns table (institution text, campus text)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(i.short_name, i.name), coalesce(c.short_name, c.name)
  from public.affiliations a
  join public.institutions i on i.id = a.institution_id
  left join public.campuses c on c.id = a.campus_id
  where a.user_id = p_user_id and a.status = 'active'
  order by a.verified_at, a.id
  limit 1
$$;

revoke all on function private.main_affiliation(uuid) from public;

-- Quién enseña una habilidad (p_skill_id) o, sin habilidad, sugerencias para
-- todo lo que la persona marcó como "quiero aprender".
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
    select c.id, c.skills, c.matched, p.display_name, p.role_type,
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
           )::integer as score
    from enriched e
  )
  select sc.id, sc.display_name, sc.role_type, m.institution, m.campus, sc.skills, sc.reciprocal,
         sc.same_campus, sc.same_institution, sc.has_availability, sc.sessions_given, sc.score
  from scored sc
  left join lateral private.main_affiliation(sc.id) m on true
  order by sc.score desc, sc.sessions_given desc, sc.display_name, sc.id
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

-- Ficha de una persona: qué enseña, qué quiere aprender, cuándo puede y
-- cuántas sesiones dio. Devuelve null si la persona no está acreditada.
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
    )
  )
  into v_result
  from public.profiles p
  left join lateral private.main_affiliation(p.id) m on true
  where p.id = p_user_id;

  return v_result;
end;
$$;

revoke all on function public.find_teachers(uuid, integer) from public, anon;
grant execute on function public.find_teachers(uuid, integer) to authenticated, service_role;
revoke all on function public.get_member(uuid) from public, anon;
grant execute on function public.get_member(uuid) to authenticated, service_role;
