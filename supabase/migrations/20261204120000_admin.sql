-- =============================================================================
-- CampusTime · Panel de moderación y administración
--
-- * staff_roles: 'moderator' (reportes, disputas, suspensiones, métricas) y
--   'admin' (todo lo anterior y además los dominios de universidades).
-- * Las funciones admin_* se llaman con la sesión de la persona (no con la
--   clave secreta): verifican el rol y dejan cada acción en audit_log.
-- * Suspender: la persona deja de estar acreditada (no busca, no aparece, no
--   escribe) y se cancelan sus clases futuras pendientes con devolución.
-- * El rol se otorga desde el servidor (service_role) con grant_staff_role.
-- =============================================================================

create type public.staff_role as enum ('admin', 'moderator');

create table public.staff_roles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role public.staff_role not null,
  created_at timestamptz not null default now()
);

comment on table public.staff_roles is 'Personas del equipo de moderación o administración.';

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_type text,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.audit_log is 'Registro inmutable de las acciones del equipo.';

create index audit_log_created_idx on public.audit_log (created_at desc);

-- -----------------------------------------------------------------------------
-- Ayudantes
-- -----------------------------------------------------------------------------

-- Verifica que quien llama sea del equipo (y admin si hace falta). Devuelve su id.
create or replace function private.require_staff(p_admin_only boolean default false)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_role public.staff_role;
begin
  select s.role into v_role
  from public.staff_roles s
  join public.profiles p on p.id = s.user_id
  where s.user_id = v_me and p.suspended_at is null;
  if v_role is null or (p_admin_only and v_role <> 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return v_me;
end;
$$;

create or replace function private.audit(p_actor uuid, p_action text, p_target_type text, p_target_id uuid, p_details jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_log (actor_id, action, target_type, target_id, details)
  values (p_actor, p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb))
$$;

-- Suspende a una persona: deja de estar acreditada y se cancelan sus clases futuras pendientes.
create or replace function private.suspend_user(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session record;
  v_cancelled integer := 0;
begin
  update public.profiles set suspended_at = now() where id = p_user_id and suspended_at is null;
  for v_session in
    select s.id from public.sessions s
    where s.status in ('requested', 'accepted') and s.starts_at > now() and p_user_id in (s.teacher_id, s.learner_id)
  loop
    perform private.refund_session(v_session.id, 'cancelled');
    update public.sessions set cancelled_at = now() where id = v_session.id;
    v_cancelled := v_cancelled + 1;
  end loop;
  return v_cancelled;
end;
$$;

-- -----------------------------------------------------------------------------
-- Rol propio y otorgamiento
-- -----------------------------------------------------------------------------

-- Rol de quien llama (null si no es del equipo). Lo usa la app para mostrar /admin.
create or replace function public.my_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select s.role from public.staff_roles s
  join public.profiles p on p.id = s.user_id
  where s.user_id = auth.uid() and p.suspended_at is null
$$;

-- Solo desde el servidor (service_role): dar o quitar un rol (null = quitar).
create or replace function public.grant_staff_role(p_user_id uuid, p_role public.staff_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_role is null then
    delete from public.staff_roles where user_id = p_user_id;
  else
    insert into public.staff_roles (user_id, role) values (p_user_id, p_role)
    on conflict (user_id) do update set role = excluded.role;
  end if;
  perform private.audit(null, case when p_role is null then 'staff_role_revoked' else 'staff_role_granted' end,
                        'profile', p_user_id, jsonb_build_object('role', p_role));
end;
$$;

-- -----------------------------------------------------------------------------
-- Métricas
-- -----------------------------------------------------------------------------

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
    'messages_7d', (select count(*) from public.messages where created_at > now() - interval '7 days'),
    'credits_in_users', (select coalesce(sum(balance_minutes), 0) from public.credit_accounts where kind = 'user'),
    'community_fund', (select coalesce(sum(balance_minutes), 0) from public.credit_accounts where kind = 'community_fund')
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Reportes y suspensiones
-- -----------------------------------------------------------------------------

create or replace function public.admin_list_reports(p_status public.report_status default 'open', p_limit integer default 50)
returns table (
  id uuid,
  created_at timestamptz,
  context public.report_context,
  context_id uuid,
  reason public.report_reason,
  details text,
  content_snapshot text,
  status public.report_status,
  resolution_note text,
  resolved_at timestamptz,
  reporter_id uuid,
  reporter_name text,
  reported_id uuid,
  reported_name text,
  reported_suspended boolean,
  reports_against integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_staff();
  return query
  select r.id, r.created_at, r.context, r.context_id, r.reason, r.details, r.content_snapshot, r.status,
         r.resolution_note, r.resolved_at, r.reporter_id, coalesce(rp.display_name, ''), r.reported_id,
         coalesce(dp.display_name, ''), dp.suspended_at is not null,
         (select count(*)::integer from public.reports x where x.reported_id = r.reported_id)
  from public.reports r
  left join public.profiles rp on rp.id = r.reporter_id
  left join public.profiles dp on dp.id = r.reported_id
  where r.status = p_status
  order by case when p_status = 'open' then r.created_at end asc, r.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

create or replace function public.admin_resolve_report(
  p_report_id uuid,
  p_status public.report_status,
  p_note text default null,
  p_suspend boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_staff();
  v_report public.reports%rowtype;
  v_cancelled integer := 0;
begin
  select * into v_report from public.reports where id = p_report_id for update;
  if not found or v_report.status <> 'open' or p_status = 'open' then
    raise exception 'invalid_state';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) > 1000 then
    raise exception 'note_too_long';
  end if;

  update public.reports
     set status = p_status, resolved_at = now(), resolution_note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_report_id;

  if p_suspend and v_report.reported_id is not null then
    v_cancelled := private.suspend_user(v_report.reported_id);
    perform private.audit(v_me, 'user_suspended', 'profile', v_report.reported_id,
                          jsonb_build_object('report_id', p_report_id, 'sessions_cancelled', v_cancelled));
  end if;
  perform private.audit(v_me, 'report_' || p_status::text, 'report', p_report_id,
                        jsonb_build_object('note', nullif(btrim(coalesce(p_note, '')), ''), 'suspended', p_suspend));
end;
$$;

create or replace function public.admin_set_suspended(p_user_id uuid, p_suspended boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_staff();
  v_cancelled integer := 0;
begin
  if p_user_id = v_me or not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'invalid_target';
  end if;
  if p_suspended then
    v_cancelled := private.suspend_user(p_user_id);
  else
    update public.profiles set suspended_at = null where id = p_user_id;
  end if;
  perform private.audit(v_me, case when p_suspended then 'user_suspended' else 'user_unsuspended' end, 'profile', p_user_id,
                        jsonb_build_object('note', nullif(btrim(coalesce(p_note, '')), ''), 'sessions_cancelled', v_cancelled));
end;
$$;

create or replace function public.admin_list_suspended()
returns table (user_id uuid, display_name text, suspended_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_staff();
  return query
  select p.id, p.display_name, p.suspended_at from public.profiles p
  where p.suspended_at is not null
  order by p.suspended_at desc;
end;
$$;

-- -----------------------------------------------------------------------------
-- Disputas
-- -----------------------------------------------------------------------------

create or replace function public.admin_list_disputes()
returns table (
  session_id uuid,
  skill_name text,
  starts_at timestamptz,
  duration_minutes integer,
  teacher_id uuid,
  teacher_name text,
  learner_id uuid,
  learner_name text,
  teacher_confirmed boolean,
  disputed_at timestamptz,
  disputed_by_teacher boolean,
  dispute_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_staff();
  return query
  select s.id, k.name, s.starts_at, s.duration_minutes, s.teacher_id, coalesce(t.display_name, ''), s.learner_id,
         coalesce(l.display_name, ''), s.teacher_confirmed_at is not null, s.disputed_at, s.disputed_by = s.teacher_id,
         s.dispute_reason
  from public.sessions s
  join public.skills k on k.id = s.skill_id
  left join public.profiles t on t.id = s.teacher_id
  left join public.profiles l on l.id = s.learner_id
  where s.status = 'disputed'
  order by s.disputed_at;
end;
$$;

-- Pagar a quien enseñó (p_pay) o devolver a quien aprendió.
create or replace function public.admin_settle_dispute(p_session_id uuid, p_pay boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_staff();
begin
  perform public.admin_resolve_dispute(p_session_id, p_pay);
  perform private.audit(v_me, case when p_pay then 'dispute_paid' else 'dispute_refunded' end, 'session', p_session_id,
                        jsonb_build_object('note', nullif(btrim(coalesce(p_note, '')), '')));
end;
$$;

-- -----------------------------------------------------------------------------
-- Dominios de universidades (solo admin)
-- -----------------------------------------------------------------------------

create or replace function public.admin_list_domain_requests()
returns table (
  domain text,
  requests integer,
  university_names text[],
  campus_names text[],
  first_requested_at timestamptz,
  pending_people integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_staff(true);
  return query
  select d.domain::text, count(*)::integer, array_agg(distinct d.university_name),
         array_remove(array_agg(distinct d.campus_name), null), min(d.created_at),
         (select count(*)::integer from public.affiliations a where a.status = 'pending_domain' and a.email_domain = d.domain)
  from public.domain_requests d
  where d.status = 'pending'
  group by d.domain
  order by min(d.created_at);
end;
$$;

-- Aprueba un dominio para una institución (y sede opcional). Devuelve cuántas personas quedaron acreditadas.
create or replace function public.admin_approve_domain_request(p_domain text, p_institution_id uuid, p_campus_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_staff(true);
  v_activated integer;
begin
  if not exists (select 1 from public.domain_requests where domain = lower(btrim(p_domain)) and status = 'pending') then
    raise exception 'invalid_state';
  end if;
  v_activated := public.admin_approve_domain(p_domain, p_institution_id, p_campus_id, true);
  perform private.audit(v_me, 'domain_approved', 'institution', p_institution_id,
                        jsonb_build_object('domain', lower(btrim(p_domain)), 'campus_id', p_campus_id, 'activated', v_activated));
  return v_activated;
end;
$$;

create or replace function public.admin_reject_domain_request(p_domain text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_staff(true);
begin
  update public.domain_requests set status = 'rejected', reviewed_at = now()
   where domain = lower(btrim(p_domain)) and status = 'pending';
  if not found then
    raise exception 'invalid_state';
  end if;
  perform private.audit(v_me, 'domain_rejected', null, null,
                        jsonb_build_object('domain', lower(btrim(p_domain)), 'note', nullif(btrim(coalesce(p_note, '')), '')));
end;
$$;

-- -----------------------------------------------------------------------------
-- Registro
-- -----------------------------------------------------------------------------

create or replace function public.admin_list_audit(p_limit integer default 100)
returns table (
  id bigint,
  created_at timestamptz,
  actor_name text,
  action text,
  target_type text,
  target_id uuid,
  details jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_staff();
  return query
  select a.id, a.created_at, coalesce(p.display_name, case when a.actor_id is null then 'Sistema' else '' end), a.action,
         a.target_type, a.target_id, a.details
  from public.audit_log a
  left join public.profiles p on p.id = a.actor_id
  order by a.created_at desc, a.id desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

-- -----------------------------------------------------------------------------
-- Permisos
-- -----------------------------------------------------------------------------

alter table public.staff_roles enable row level security;
alter table public.audit_log enable row level security;

revoke all on public.staff_roles, public.audit_log from public, anon, authenticated;
grant all on public.staff_roles, public.audit_log to service_role;

revoke all on function private.require_staff(boolean) from public;
revoke all on function private.audit(uuid, text, text, uuid, jsonb) from public;
revoke all on function private.suspend_user(uuid) from public;

revoke all on function public.grant_staff_role(uuid, public.staff_role) from public, anon, authenticated;
grant execute on function public.grant_staff_role(uuid, public.staff_role) to service_role;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.my_staff_role()',
    'public.admin_overview()',
    'public.admin_list_reports(public.report_status, integer)',
    'public.admin_resolve_report(uuid, public.report_status, text, boolean)',
    'public.admin_set_suspended(uuid, boolean, text)',
    'public.admin_list_suspended()',
    'public.admin_list_disputes()',
    'public.admin_settle_dispute(uuid, boolean, text)',
    'public.admin_list_domain_requests()',
    'public.admin_approve_domain_request(text, uuid, uuid)',
    'public.admin_reject_domain_request(text, text)',
    'public.admin_list_audit(integer)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;
