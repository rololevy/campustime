-- =============================================================================
-- CampusTime · Invitaciones desde la lista de espera y métricas de la beta
--
-- * Invitaciones por tandas (solo admin): se marcan las próximas personas de la
--   lista de espera que todavía no tienen cuenta, respetando un tope diario
--   (el cupo de emails de Brevo es compartido con los códigos de ingreso). Si
--   un envío falla, la persona vuelve a quedar pendiente.
-- * Métricas de la beta (todo el equipo): los cuatro objetivos del plan, semana
--   a semana y por universidad. Solo números agregados, sin datos personales.
-- =============================================================================

insert into private.settings (key, value) values ('waitlist_invites_per_day', 100)
on conflict (key) do nothing;

-- ¿Ya tiene cuenta? Por el email con el que entra o por un email institucional verificado.
create or replace function private.has_account(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users u where lower(u.email) = p_email)
      or exists (select 1 from public.affiliations a where a.email = p_email)
$$;

revoke all on function private.has_account(text) from public;

-- -----------------------------------------------------------------------------
-- Lista de espera
-- -----------------------------------------------------------------------------

create or replace function public.admin_waitlist_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := private.setting('waitlist_invites_per_day');
  v_last_day integer;
begin
  perform private.require_staff(true);
  select count(*) into v_last_day from public.waitlist_entries where invited_at > now() - interval '24 hours';

  return (
    with entries as (
      select w.institution_id,
             coalesce(i.name, w.university_name) as university,
             w.invited_at is not null as invited,
             w.invited_at is null and private.has_account(w.email) as member
      from public.waitlist_entries w
      left join public.institutions i on i.id = w.institution_id
    )
    select jsonb_build_object(
      'total', (select count(*) from entries),
      'invited', (select count(*) from entries where invited),
      'members', (select count(*) from entries where member),
      'pending', (select count(*) from entries where not invited and not member),
      'daily_limit', v_limit,
      'remaining_today', greatest(v_limit - v_last_day, 0),
      'by_university', coalesce((
        select jsonb_agg(u order by u.total desc, u.university)
        from (
          select institution_id, university,
                 count(*) as total,
                 count(*) filter (where not invited and not member) as pending,
                 count(*) filter (where invited) as invited,
                 count(*) filter (where member) as members
          from entries
          group by institution_id, university
        ) u
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- Marca como invitadas a las próximas personas (por orden de inscripción) y las
-- devuelve para que el servidor les mande el email. Sin universidad, de todas.
create or replace function public.admin_claim_waitlist_invites(p_limit integer, p_institution_id uuid default null)
returns table (id uuid, email text, wants_to_teach text, wants_to_learn text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_staff(true);
  v_remaining integer;
  v_count integer;
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'invalid_amount';
  end if;
  select private.setting('waitlist_invites_per_day') - count(*) into v_remaining
  from public.waitlist_entries w where w.invited_at > now() - interval '24 hours';
  if v_remaining <= 0 then
    raise exception 'daily_limit';
  end if;

  return query
  with picked as (
    select w.id
    from public.waitlist_entries w
    where w.invited_at is null
      and (p_institution_id is null or w.institution_id = p_institution_id)
      and not private.has_account(w.email)
    order by w.created_at, w.id
    limit least(p_limit, v_remaining)
    for update skip locked
  )
  update public.waitlist_entries w
     set invited_at = now()
    from picked
   where w.id = picked.id
  returning w.id, w.email::text, w.wants_to_teach, w.wants_to_learn;

  get diagnostics v_count = row_count;
  if v_count > 0 then
    perform private.audit(v_me, 'waitlist_invited', 'institution', p_institution_id, jsonb_build_object('count', v_count));
  end if;
end;
$$;

-- Si el email no salió, la persona vuelve a quedar pendiente (y no cuenta para el tope).
create or replace function public.admin_release_waitlist_invites(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_staff(true);
  v_count integer;
begin
  update public.waitlist_entries
     set invited_at = null
   where id = any (p_ids) and invited_at > now() - interval '1 hour';
  get diagnostics v_count = row_count;
  if v_count > 0 then
    perform private.audit(v_me, 'waitlist_invites_failed', null, null, jsonb_build_object('count', v_count));
  end if;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- Métricas de la beta
-- -----------------------------------------------------------------------------

create or replace function public.admin_beta_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz constant text := 'America/Argentina/Buenos_Aires';
  v_result jsonb;
begin
  perform private.require_staff();

  with
  -- Personas acreditadas (no suspendidas) y cuándo se acreditaron por primera
  -- vez: el bono de bienvenida se da justo en ese momento.
  people as (
    select p.id as user_id,
           coalesce(
             (select min(m.created_at) from public.credit_movements m
                join public.credit_accounts c on c.id = m.to_account
               where c.owner_id = p.id and m.kind = 'welcome_bonus'),
             (select min(a.verified_at) from public.affiliations a where a.user_id = p.id and a.status = 'active')
           ) as accredited_at,
           exists (select 1 from public.user_skills s where s.user_id = p.id) as activated,
           exists (select 1 from public.user_skills s where s.user_id = p.id and s.direction = 'teach') as teaches
    from public.profiles p
    where p.suspended_at is null
      and exists (select 1 from public.affiliations a where a.user_id = p.id and a.status = 'active')
  ),
  cohort as (
    select b.user_id,
           exists (
             select 1 from public.sessions s
              where s.status = 'completed'
                and (s.teacher_id = b.user_id or s.learner_id = b.user_id)
                and s.completed_at <= b.accredited_at + interval '30 days'
           ) as had_class
    from people b
    where b.accredited_at <= now() - interval '30 days'
  ),
  -- Pedidos que ya tuvieron (o debieron tener) respuesta: respondidos, vencidos
  -- o sin respuesta hace más de 24 h. Los que canceló quien pidió antes de
  -- recibir respuesta no cuentan.
  answerable as (
    select s.responded_at - s.created_at as wait
    from public.sessions s
    where s.responded_at is not null
       or s.status = 'expired'
       or (s.status = 'requested' and s.created_at < now() - interval '24 hours')
  ),
  weeks as (
    select w as week_start
    from generate_series(
      date_trunc('week', now() at time zone v_tz) - interval '7 weeks',
      date_trunc('week', now() at time zone v_tz),
      interval '1 week'
    ) as w
  )
  select jsonb_build_object(
    'accredited', (select count(*) from people),
    'activated', (select count(*) from people where activated),
    'cohort_30d', (select count(*) from cohort),
    'cohort_30d_with_class', (select count(*) from cohort where had_class),
    'requests_closed', (select count(*) from public.sessions
                         where status in ('completed', 'rejected', 'cancelled', 'expired', 'refunded')),
    'requests_completed', (select count(*) from public.sessions where status = 'completed'),
    'requests_answerable', (select count(*) from answerable),
    'requests_answered_24h', (select count(*) from answerable where wait <= interval '24 hours'),
    'median_response_hours', (
      select round((extract(epoch from percentile_cont(0.5) within group (order by wait)) / 3600)::numeric, 1)
      from answerable where wait is not null
    ),
    'weekly', (
      select jsonb_agg(jsonb_build_object(
        'week_start', to_char(w.week_start, 'YYYY-MM-DD'),
        'accredited', (select count(*) from people b
                        where (b.accredited_at at time zone v_tz) >= w.week_start
                          and (b.accredited_at at time zone v_tz) < w.week_start + interval '1 week'),
        'requested', (select count(*) from public.sessions s
                       where (s.created_at at time zone v_tz) >= w.week_start
                         and (s.created_at at time zone v_tz) < w.week_start + interval '1 week'),
        'completed', (select count(*) from public.sessions s
                       where s.status = 'completed'
                         and (s.completed_at at time zone v_tz) >= w.week_start
                         and (s.completed_at at time zone v_tz) < w.week_start + interval '1 week'),
        'minutes_taught', (select coalesce(sum(s.duration_minutes), 0) from public.sessions s
                            where s.status = 'completed'
                              and (s.completed_at at time zone v_tz) >= w.week_start
                              and (s.completed_at at time zone v_tz) < w.week_start + interval '1 week'),
        'messages', (select count(*) from public.messages m
                      where (m.created_at at time zone v_tz) >= w.week_start
                        and (m.created_at at time zone v_tz) < w.week_start + interval '1 week')
      ) order by w.week_start desc)
      from weeks w
    ),
    'by_institution', coalesce((
      select jsonb_agg(row_to_json(t) order by t.accredited desc, t.name)
      from (
        select i.name,
               count(distinct b.user_id) as accredited,
               count(distinct b.user_id) filter (where b.activated) as activated,
               count(distinct b.user_id) filter (where b.teaches) as teachers,
               (select count(*) from public.sessions s
                 where s.status = 'completed'
                   and exists (select 1 from public.affiliations a2
                                where a2.institution_id = i.id and a2.status = 'active'
                                  and a2.user_id in (s.teacher_id, s.learner_id))) as completed
        from public.institutions i
        join public.affiliations a on a.institution_id = i.id and a.status = 'active'
        join people b on b.user_id = a.user_id
        group by i.id, i.name
        order by count(distinct b.user_id) desc, i.name
        limit 30
      ) t
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_waitlist_summary()',
    'public.admin_claim_waitlist_invites(integer, uuid)',
    'public.admin_release_waitlist_invites(uuid[])',
    'public.admin_beta_metrics()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;
