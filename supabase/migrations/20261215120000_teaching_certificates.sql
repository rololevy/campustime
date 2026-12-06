-- =============================================================================
-- CampusTime · Certificado de horas enseñadas
--
-- Quien enseñó puede descargar un PDF con sus horas. Para que quien lo reciba
-- pueda comprobar que es auténtico, cada certificado guarda una copia de lo que
-- dice (una "foto" a la fecha de emisión) con un código al azar, y la página
-- pública /certificados/<código> la muestra.
--
-- - Cuentan las clases completadas en las que la persona enseñó.
-- - Si nada cambió desde el último certificado, se reutiliza (mismo código).
-- - Si se borra la cuenta, sus certificados se borran y dejan de verificarse.
-- =============================================================================

create table public.teaching_certificates (
  id uuid primary key default gen_random_uuid(),
  -- 20 caracteres de un alfabeto de 32 (100 bits): imposible de adivinar.
  code text not null unique check (code ~ '^[2-9A-HJ-NP-Z]{20}$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  data jsonb not null,
  issued_at timestamptz not null default clock_timestamp()
);

comment on table public.teaching_certificates is
  'Certificados de horas enseñadas emitidos, con la copia de lo que dicen para verificarlos.';

create index teaching_certificates_user_idx on public.teaching_certificates (user_id, issued_at desc);

alter table public.teaching_certificates enable row level security;
revoke all on public.teaching_certificates from anon, authenticated;
grant all on public.teaching_certificates to service_role;

-- Código al azar sin caracteres confundibles (sin 0, 1, I ni O). Cada byte
-- módulo 32 es uniforme porque 256 es múltiplo de 32.
create or replace function private.new_certificate_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', get_byte(b.bytes, i) % 32 + 1, 1), '' order by i)
  from (select extensions.gen_random_bytes(20) as bytes) b, generate_series(0, 19) as i;
$$;

-- Lo que dice el certificado de una persona hoy, o null si no enseñó ninguna clase.
create or replace function private.teaching_summary(p_user_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with taught as (
    select s.learner_id, s.duration_minutes, s.starts_at, k.name as skill
    from public.sessions s
    join public.skills k on k.id = s.skill_id
    where s.teacher_id = p_user_id and s.status = 'completed'
  ),
  by_skill as (
    select skill, count(*)::integer as sessions, sum(duration_minutes)::integer as minutes
    from taught group by skill
  )
  select case when not exists (select 1 from taught) then null else jsonb_build_object(
    'name', (select coalesce(nullif(p.display_name, ''), 'Persona sin nombre') from public.profiles p where p.id = p_user_id),
    'institutions', coalesce((
      select jsonb_agg(distinct i.name || coalesce(' – ' || c.name, ''))
      from public.affiliations a
      join public.institutions i on i.id = a.institution_id
      left join public.campuses c on c.id = a.campus_id
      where a.user_id = p_user_id and a.status = 'active'
    ), '[]'::jsonb),
    'total_minutes', (select sum(duration_minutes)::integer from taught),
    'sessions', (select count(*)::integer from taught),
    'learners', (select count(distinct learner_id)::integer from taught),
    'first_at', (select min(starts_at) from taught),
    'last_at', (select max(starts_at) from taught),
    'skills', (select jsonb_agg(jsonb_build_object('name', skill, 'sessions', sessions, 'minutes', minutes)
                                order by minutes desc, skill) from by_skill)
  ) end;
$$;

-- Emite (o reutiliza, si nada cambió) el certificado de quien llama.
create or replace function public.issue_teaching_certificate()
returns table (code text, issued_at timestamptz, data jsonb)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_data jsonb;
  v_last public.teaching_certificates%rowtype;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_me and p.suspended_at is not null) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_data := private.teaching_summary(v_me);
  if v_data is null then
    raise exception 'nothing_to_certify';
  end if;

  select * into v_last from public.teaching_certificates t
  where t.user_id = v_me order by t.issued_at desc limit 1;
  if v_last.id is not null and v_last.data = v_data then
    return query select v_last.code, v_last.issued_at, v_last.data;
    return;
  end if;

  if (select count(*) from public.teaching_certificates t
       where t.user_id = v_me and t.issued_at > now() - interval '1 day') >= 10 then
    raise exception 'rate_limited';
  end if;

  return query
    insert into public.teaching_certificates (code, user_id, data)
    values (private.new_certificate_code(), v_me, v_data)
    returning teaching_certificates.code, teaching_certificates.issued_at, teaching_certificates.data;
end;
$$;

-- Verificación pública: con el código (sin importar guiones, espacios ni
-- mayúsculas) devuelve lo que dice el certificado. Nada más de la persona.
create or replace function public.verify_teaching_certificate(p_code text)
returns table (code text, issued_at timestamptz, data jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select t.code, t.issued_at, t.data
  from public.teaching_certificates t
  where t.code = upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
$$;

-- -----------------------------------------------------------------------------
-- Descarga de datos: suma los certificados emitidos
-- -----------------------------------------------------------------------------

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
    ), '[]'::jsonb),
    'document_requests', coalesce((
      select jsonb_agg(jsonb_build_object('institution', i.name, 'campus', c.name, 'status', d.status, 'note', d.note,
                                          'file_type', d.file_type, 'created_at', d.created_at, 'reviewed_at', d.reviewed_at,
                                          'file_deleted_at', d.file_deleted_at)
                       order by d.created_at)
      from public.document_requests d
      join public.institutions i on i.id = d.institution_id
      left join public.campuses c on c.id = d.campus_id
      where d.user_id = auth.uid()
    ), '[]'::jsonb),
    'teaching_certificates', coalesce((
      select jsonb_agg(jsonb_build_object('code', t.code, 'issued_at', t.issued_at, 'data', t.data) order by t.issued_at)
      from public.teaching_certificates t where t.user_id = auth.uid()
    ), '[]'::jsonb)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------

revoke all on function private.new_certificate_code() from public;
revoke all on function private.teaching_summary(uuid) from public;

revoke all on function public.issue_teaching_certificate() from public, anon;
grant execute on function public.issue_teaching_certificate() to authenticated, service_role;

revoke all on function public.verify_teaching_certificate(text) from public;
grant execute on function public.verify_teaching_certificate(text) to anon, authenticated, service_role;

revoke all on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated, service_role;
