-- =============================================================================
-- CampusTime · Acreditación con constancia
--
-- Para quien no tiene email institucional (su universidad no se lo da, o su
-- dominio no está registrado): sube una constancia (de alumno regular, de
-- trabajo o similar) y el equipo la revisa a mano.
--
-- - El archivo va a un bucket privado de Storage que solo usa el servidor (con
--   la clave secreta): nadie más lo puede leer, ni siquiera quien lo subió.
-- - Lo revisa un admin (con el segundo paso). Al aprobar, se crea una afiliación
--   activa sin email (método "document") y sale el bono de bienvenida por el
--   trigger de siempre.
-- - Apenas se decide, el servidor borra el archivo. Lo que no se revisa en 30
--   días vence y su archivo se borra igual.
-- - Se guarda el SHA-256 del archivo (no permite reconstruirlo) para que la
--   misma constancia no acredite dos cuentas.
-- =============================================================================

create type public.affiliation_method as enum ('email', 'document');
create type public.document_request_status as enum ('pending', 'approved', 'rejected', 'cancelled', 'expired');

-- -----------------------------------------------------------------------------
-- Afiliaciones sin email
-- -----------------------------------------------------------------------------

alter table public.affiliations
  add column method public.affiliation_method not null default 'email',
  alter column email drop not null,
  alter column email_domain drop not null,
  add constraint affiliations_method_email_check
    check ((method = 'email') = (email is not null and email_domain is not null)),
  add constraint affiliations_document_status_check
    check (method = 'email' or status <> 'pending_domain');

comment on table public.affiliations is
  'Pertenencia verificada de una persona a una institución (y sede): con un email institucional o con una constancia que revisó el equipo.';

-- -----------------------------------------------------------------------------
-- Pedidos con constancia
-- -----------------------------------------------------------------------------

create table public.document_requests (
  id uuid primary key default gen_random_uuid(),
  -- Si se borra la cuenta, el pedido queda sin identificar (y se cancela si
  -- estaba pendiente) hasta que el servidor borra el archivo.
  user_id uuid references public.profiles (id) on delete set null,
  institution_id uuid not null references public.institutions (id) on delete restrict,
  campus_id uuid,
  file_path text check (char_length(file_path) <= 200),
  file_type text not null check (file_type in ('application/pdf', 'image/jpeg', 'image/png')),
  file_size integer not null check (file_size between 1 and 4194304),
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  file_deleted_at timestamptz,
  status public.document_request_status not null default 'pending',
  -- Lo que el equipo le dice a la persona (obligatorio al rechazar).
  note text check (char_length(note) <= 300),
  created_at timestamptz not null default clock_timestamp(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  foreign key (institution_id, campus_id)
    references public.campuses (institution_id, id)
    on delete set null (campus_id)
);

comment on table public.document_requests is
  'Pedidos de acreditación con constancia. El archivo vive en Storage (bucket privado) solo hasta que se revisa.';

create unique index document_requests_one_pending_idx on public.document_requests (user_id) where status = 'pending';
create index document_requests_user_idx on public.document_requests (user_id, created_at desc);
create index document_requests_status_idx on public.document_requests (status, created_at);
create index document_requests_sha_idx on public.document_requests (file_sha256);
create index document_requests_institution_campus_idx on public.document_requests (institution_id, campus_id);
create index document_requests_reviewed_by_idx on public.document_requests (reviewed_by);

alter table public.document_requests enable row level security;
revoke all on public.document_requests from anon, authenticated;
grant all on public.document_requests to service_role;

-- Al borrarse la cuenta (user_id pasa a nulo), un pedido pendiente se cancela.
create or replace function private.cancel_orphan_document_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.user_id is null and old.user_id is not null and old.status = 'pending' then
    new.status := 'cancelled';
    new.reviewed_at := now();
  end if;
  return new;
end;
$$;

create trigger cancel_when_account_deleted
  before update of user_id on public.document_requests
  for each row execute function private.cancel_orphan_document_request();

-- -----------------------------------------------------------------------------
-- Funciones de la persona
-- -----------------------------------------------------------------------------

-- Registra el pedido y devuelve dónde guardar el archivo. El servidor valida el
-- archivo, llama a esta función con la sesión de la persona y después lo sube.
create or replace function public.request_document_verification(
  p_institution_id uuid,
  p_campus_id uuid,
  p_file_type text,
  p_file_size integer,
  p_file_sha256 text
)
returns table (id uuid, file_path text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := auth.uid();
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_me and p.suspended_at is not null) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.affiliations a where a.user_id = v_me and a.status = 'active') then
    raise exception 'already_accredited';
  end if;
  if exists (select 1 from public.document_requests d where d.user_id = v_me and d.status = 'pending') then
    raise exception 'already_pending';
  end if;
  if (select count(*) from public.document_requests d
       where d.user_id = v_me and d.created_at > now() - interval '30 days') >= 5 then
    raise exception 'rate_limited';
  end if;
  if not exists (select 1 from public.institutions i where i.id = p_institution_id and i.status = 'active') then
    raise exception 'invalid_institution';
  end if;
  if p_campus_id is not null and not exists (
    select 1 from public.campuses c
    where c.id = p_campus_id and c.institution_id = p_institution_id and c.status = 'active'
  ) then
    raise exception 'invalid_campus';
  end if;
  if p_file_type is null or p_file_type not in ('application/pdf', 'image/jpeg', 'image/png')
     or p_file_size is null or p_file_size not between 1 and 4194304
     or p_file_sha256 is null or p_file_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_file';
  end if;
  -- La misma constancia no acredita dos cuentas.
  if exists (
    select 1 from public.document_requests d
    where d.file_sha256 = p_file_sha256 and d.status in ('pending', 'approved')
      and d.user_id is distinct from v_me
  ) then
    raise exception 'duplicate_document';
  end if;

  v_path := v_me::text || '/' || v_id::text
         || case p_file_type when 'application/pdf' then '.pdf' when 'image/png' then '.png' else '.jpg' end;
  insert into public.document_requests (id, user_id, institution_id, campus_id, file_path, file_type, file_size, file_sha256)
  values (v_id, v_me, p_institution_id, p_campus_id, v_path, p_file_type, p_file_size, p_file_sha256);

  return query select v_id, v_path;
end;
$$;

create or replace function public.cancel_document_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.document_requests d
     set status = 'cancelled', reviewed_at = now()
   where d.id = p_id and d.user_id = auth.uid() and d.status = 'pending';
  if not found then
    raise exception 'invalid_state';
  end if;
end;
$$;

-- Los últimos pedidos propios (sin el archivo ni quién revisó).
create or replace function public.my_document_requests()
returns table (
  id uuid,
  institution text,
  campus text,
  status public.document_request_status,
  note text,
  created_at timestamptz,
  reviewed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, coalesce(i.short_name, i.name), c.name, d.status, d.note, d.created_at, d.reviewed_at
  from public.document_requests d
  join public.institutions i on i.id = d.institution_id
  left join public.campuses c on c.id = d.campus_id
  where d.user_id = auth.uid()
  order by d.created_at desc
  limit 5;
$$;

-- -----------------------------------------------------------------------------
-- Funciones del equipo (solo admin, con el segundo paso)
-- -----------------------------------------------------------------------------

create or replace function public.admin_list_document_requests(
  p_status public.document_request_status default 'pending',
  p_limit integer default 50
)
returns table (
  id uuid,
  user_id uuid,
  display_name text,
  role_type public.member_role,
  institution text,
  campus text,
  file_path text,
  file_type text,
  file_size integer,
  status public.document_request_status,
  note text,
  created_at timestamptz,
  reviewed_at timestamptz,
  earlier_requests integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_staff(true);
  return query
    select d.id, d.user_id, coalesce(p.display_name, 'Cuenta borrada'), p.role_type,
           coalesce(i.short_name, i.name), c.name,
           case when d.file_deleted_at is null then d.file_path end,
           d.file_type, d.file_size, d.status, d.note, d.created_at, d.reviewed_at,
           (select count(*)::integer from public.document_requests e
             where e.user_id = d.user_id and e.id <> d.id and e.created_at < d.created_at)
    from public.document_requests d
    left join public.profiles p on p.id = d.user_id
    join public.institutions i on i.id = d.institution_id
    left join public.campuses c on c.id = d.campus_id
    where d.status = p_status
    order by case when p_status = 'pending' then d.created_at end asc, d.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- Aprueba (crea la afiliación) o rechaza con un motivo que ve la persona.
-- Devuelve lo necesario para avisarle por mail.
create or replace function public.admin_review_document_request(p_id uuid, p_approve boolean, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_staff(true);
  v_req public.document_requests%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into v_req from public.document_requests d where d.id = p_id for update;
  if v_req.id is null then
    raise exception 'not_found';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'invalid_state';
  end if;
  if v_req.user_id is null or v_req.user_id = v_me then
    raise exception 'invalid_target';
  end if;
  if not p_approve and (v_note is null or char_length(v_note) < 5) then
    raise exception 'reason_required';
  end if;
  if char_length(v_note) > 300 then
    raise exception 'reason_too_long';
  end if;

  if p_approve then
    insert into public.affiliations (user_id, email, email_domain, institution_id, campus_id, campus_locked, status, method)
    values (v_req.user_id, null, null, v_req.institution_id, v_req.campus_id, v_req.campus_id is not null, 'active', 'document');
  end if;

  update public.document_requests d
     set status = case when p_approve then 'approved' else 'rejected' end::public.document_request_status,
         note = v_note, reviewed_at = now(), reviewed_by = v_me
   where d.id = p_id;

  perform private.audit(v_me, case when p_approve then 'document_approved' else 'document_rejected' end,
                        'profile', v_req.user_id, jsonb_build_object('institution_id', v_req.institution_id));

  return jsonb_build_object(
    'user_id', v_req.user_id,
    'approved', p_approve,
    'institution', (select coalesce(i.short_name, i.name) from public.institutions i where i.id = v_req.institution_id),
    'note', v_note
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Limpieza de archivos (solo el servidor, con la clave secreta)
-- -----------------------------------------------------------------------------

-- Archivos de pedidos ya decididos (o cancelados, o vencidos) que falta borrar.
create or replace function public.document_files_to_delete(p_limit integer default 50)
returns table (id uuid, file_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.file_path
  from public.document_requests d
  where d.status <> 'pending' and d.file_deleted_at is null and d.file_path is not null
  order by d.reviewed_at nulls first, d.created_at
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

create or replace function public.mark_document_files_deleted(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.document_requests d
     set file_deleted_at = now(), file_path = null
   where d.id = any (p_ids) and d.status <> 'pending' and d.file_deleted_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Lo que nadie revisó en 30 días vence (el archivo se borra en la próxima limpieza).
create or replace function private.expire_document_requests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.document_requests d
     set status = 'expired', reviewed_at = now()
   where d.status = 'pending' and d.created_at < now() - interval '30 days';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- Resumen del panel: suma las constancias por revisar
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
    'documents_pending', (select count(*) from public.document_requests where status = 'pending'),
    'feedback_new', (select count(*) from public.feedback where status = 'new'),
    'messages_7d', (select count(*) from public.messages where created_at > now() - interval '7 days'),
    'credits_in_users', (select coalesce(sum(balance_minutes), 0) from public.credit_accounts where kind = 'user'),
    'community_fund', (select coalesce(sum(balance_minutes), 0) from public.credit_accounts where kind = 'community_fund')
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Descarga de datos: suma los pedidos con constancia (sin el archivo)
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
    ), '[]'::jsonb)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------

revoke all on function private.cancel_orphan_document_request() from public;
revoke all on function private.expire_document_requests() from public;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.request_document_verification(uuid, uuid, text, integer, text)',
    'public.cancel_document_request(uuid)',
    'public.my_document_requests()',
    'public.admin_list_document_requests(public.document_request_status, integer)',
    'public.admin_review_document_request(uuid, boolean, text)',
    'public.admin_overview()',
    'public.export_my_data()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;

  foreach f in array array[
    'public.document_files_to_delete(integer)',
    'public.mark_document_files_deleted(uuid[])'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Storage y tarea diaria (existen en Supabase; en los tests con PGlite no)
-- -----------------------------------------------------------------------------

do $$
begin
  -- Bucket privado y sin políticas: solo lo usa el servidor con la clave secreta.
  if exists (select 1 from pg_namespace where nspname = 'storage')
     and exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('constancias', 'constancias', false, 4194304, array['application/pdf', 'image/jpeg', 'image/png'])
    on conflict (id) do nothing;
  end if;

  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('expire-document-requests', '20 6 * * *', 'select private.expire_document_requests()');
  end if;
end;
$$;
