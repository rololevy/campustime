-- =============================================================================
-- CampusTime · Créditos, disponibilidad y sesiones
--
-- Reglas (docs/decisiones-de-producto.md):
-- * 1 crédito = 60 minutos; todo se guarda en minutos.
-- * Libro mayor de doble entrada: la cuenta `system` emite los bonos y queda
--   negativa, así que la suma de todos los saldos es siempre cero.
-- * Al pedir una sesión, el costo se RESERVA (held). Se paga al confirmarse:
--   quien aprende confirma, o quien enseña confirma y no hay objeción en 72 h.
--   Si nadie confirma en 7 días, la reserva vuelve. Las disputas las resuelve
--   moderación.
-- * Sesiones solo virtuales: quien enseña pega el link al aceptar.
-- * Tope de sesiones pagas por par de personas por semana (antifraude).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Configuración
-- -----------------------------------------------------------------------------

create table private.settings (
  key text primary key,
  value integer not null
);

insert into private.settings (key, value) values
  ('welcome_bonus_minutes', 120),
  ('request_expiry_hours', 48),
  ('auto_complete_hours', 72),
  ('abandon_days', 7),
  ('max_paid_sessions_per_pair_per_week', 3),
  ('monthly_donation_limit_minutes', 300);

create or replace function private.setting(p_key text)
returns integer
language sql
stable
set search_path = ''
as $$
  select value from private.settings where key = p_key
$$;

revoke all on function private.setting(text) from public;

-- -----------------------------------------------------------------------------
-- Cuentas y movimientos
-- -----------------------------------------------------------------------------

create type public.credit_account_kind as enum ('user', 'system', 'community_fund');
create type public.credit_movement_kind as enum ('welcome_bonus', 'session_payment', 'donation', 'adjustment', 'account_closure');

create table public.credit_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid unique references public.profiles (id) on delete cascade,
  kind public.credit_account_kind not null,
  balance_minutes integer not null default 0,
  held_minutes integer not null default 0,
  created_at timestamptz not null default now(),
  check ((kind = 'user') = (owner_id is not null)),
  check (kind <> 'user' or (held_minutes >= 0 and balance_minutes >= held_minutes))
);

comment on table public.credit_accounts is
  'Saldo de créditos en minutos. Disponible = balance - held (reservado para sesiones pedidas).';

create unique index credit_accounts_single_system_idx on public.credit_accounts (kind) where kind <> 'user';

insert into public.credit_accounts (kind) values ('system'), ('community_fund');

create table public.credit_movements (
  id uuid primary key default gen_random_uuid(),
  kind public.credit_movement_kind not null,
  from_account uuid references public.credit_accounts (id) on delete set null,
  to_account uuid references public.credit_accounts (id) on delete set null,
  minutes integer not null check (minutes > 0),
  session_id uuid,
  memo text check (char_length(memo) <= 200),
  created_by uuid,
  created_at timestamptz not null default now()
);

comment on table public.credit_movements is 'Libro mayor inmutable de créditos.';

create index credit_movements_from_idx on public.credit_movements (from_account, created_at desc);
create index credit_movements_to_idx on public.credit_movements (to_account, created_at desc);
create index credit_movements_session_idx on public.credit_movements (session_id);

create or replace function private.account_of(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select a.id into v_id from public.credit_accounts a where a.owner_id = p_user_id;
  if v_id is null then
    insert into public.credit_accounts (owner_id, kind) values (p_user_id, 'user')
    on conflict (owner_id) do nothing;
    select a.id into v_id from public.credit_accounts a where a.owner_id = p_user_id;
  end if;
  return v_id;
end;
$$;

create or replace function private.special_account(p_kind public.credit_account_kind)
returns uuid
language sql
stable
set search_path = ''
as $$
  select id from public.credit_accounts where kind = p_kind
$$;

-- Mueve créditos entre dos cuentas y lo asienta. Los CHECK de credit_accounts
-- impiden que una persona quede con saldo menor a lo reservado.
create or replace function private.transfer(
  p_from uuid, p_to uuid, p_minutes integer, p_kind public.credit_movement_kind,
  p_session_id uuid default null, p_memo text default null, p_actor uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_minutes <= 0 then
    raise exception 'invalid_amount';
  end if;
  update public.credit_accounts set balance_minutes = balance_minutes - p_minutes where id = p_from;
  update public.credit_accounts set balance_minutes = balance_minutes + p_minutes where id = p_to;
  insert into public.credit_movements (kind, from_account, to_account, minutes, session_id, memo, created_by)
  values (p_kind, p_from, p_to, p_minutes, p_session_id, p_memo, p_actor);
end;
$$;

-- Bono de bienvenida: una sola vez por persona, al quedar acreditada.
create or replace function private.grant_welcome_bonus()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  if new.status <> 'active' then
    return new;
  end if;
  v_account := private.account_of(new.user_id);
  if exists (
    select 1 from public.credit_movements m where m.to_account = v_account and m.kind = 'welcome_bonus'
  ) then
    return new;
  end if;
  perform private.transfer(
    private.special_account('system'), v_account, private.setting('welcome_bonus_minutes'),
    'welcome_bonus', null, 'Bono de bienvenida'
  );
  return new;
end;
$$;

create trigger grant_welcome_bonus
  after insert or update of status on public.affiliations
  for each row execute function private.grant_welcome_bonus();

-- Si se borra una cuenta de persona, su saldo pasa al fondo solidario para que
-- el libro siga cuadrando.
create or replace function private.close_credit_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.kind = 'user' and old.balance_minutes <> 0 then
    update public.credit_accounts
       set balance_minutes = balance_minutes + old.balance_minutes
     where kind = 'community_fund';
    insert into public.credit_movements (kind, from_account, to_account, minutes, memo)
    values ('account_closure', null, private.special_account('community_fund'), abs(old.balance_minutes),
            'Cierre de cuenta');
  end if;
  return old;
end;
$$;

create trigger close_credit_account
  after delete on public.credit_accounts
  for each row execute function private.close_credit_account();

-- -----------------------------------------------------------------------------
-- Disponibilidad semanal (hora de Argentina)
-- -----------------------------------------------------------------------------

create table public.availability_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7), -- 1 = lunes … 7 = domingo
  start_time time not null,
  end_time time not null,
  created_at timestamptz not null default now(),
  check (start_time < end_time),
  check (extract(minute from start_time) in (0, 30) and extract(minute from end_time) in (0, 30))
);

comment on table public.availability_slots is
  'Franjas semanales en las que alguien puede enseñar, en hora de America/Argentina/Buenos_Aires.';

create index availability_slots_user_idx on public.availability_slots (user_id, weekday);

-- -----------------------------------------------------------------------------
-- Sesiones
-- -----------------------------------------------------------------------------

create type public.session_status as enum (
  'requested', 'accepted', 'rejected', 'cancelled', 'expired', 'completed', 'disputed', 'refunded'
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  learner_id uuid not null references public.profiles (id) on delete cascade,
  skill_id uuid not null references public.skills (id) on delete restrict,
  starts_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 30 and 180 and duration_minutes % 30 = 0),
  status public.session_status not null default 'requested',
  note text check (char_length(note) <= 500),
  meeting_url text check (meeting_url ~ '^https://[^\s]+$' and char_length(meeting_url) <= 300),
  paid boolean not null default false,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid,
  teacher_confirmed_at timestamptz,
  learner_confirmed_at timestamptz,
  completed_at timestamptz,
  disputed_at timestamptz,
  disputed_by uuid,
  dispute_reason text check (char_length(dispute_reason) <= 500),
  check (teacher_id <> learner_id)
);

comment on table public.sessions is 'Sesiones de enseñanza virtuales entre dos personas.';

create index sessions_teacher_idx on public.sessions (teacher_id, starts_at desc);
create index sessions_learner_idx on public.sessions (learner_id, starts_at desc);
create index sessions_skill_idx on public.sessions (skill_id);
create index sessions_open_idx on public.sessions (status) where status in ('requested', 'accepted', 'disputed');

create or replace function private.session_range(p_starts_at timestamptz, p_minutes integer)
returns tstzrange
language sql
immutable
set search_path = ''
as $$
  select tstzrange(p_starts_at, p_starts_at + make_interval(mins => p_minutes))
$$;

-- ¿La persona tiene otra sesión pedida o aceptada que se superpone?
create or replace function private.has_overlap(
  p_user_id uuid, p_starts_at timestamptz, p_minutes integer, p_except uuid default null
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.sessions s
    where (s.teacher_id = p_user_id or s.learner_id = p_user_id)
      and s.status in ('requested', 'accepted')
      and s.id is distinct from p_except
      and private.session_range(s.starts_at, s.duration_minutes) && private.session_range(p_starts_at, p_minutes)
  )
$$;

-- ¿El horario pedido entra en una franja de disponibilidad de quien enseña?
create or replace function private.within_availability(p_teacher uuid, p_starts_at timestamptz, p_minutes integer)
returns boolean
language sql
stable
set search_path = ''
as $$
  with l as (
    select (p_starts_at at time zone 'America/Argentina/Buenos_Aires') as starts,
           (p_starts_at at time zone 'America/Argentina/Buenos_Aires') + make_interval(mins => p_minutes) as ends
  )
  select exists (
    select 1
    from public.availability_slots a
    cross join l
    where a.user_id = p_teacher
      and a.weekday = extract(isodow from l.starts)
      and l.ends::date = l.starts::date -- no cruza la medianoche
      and a.start_time <= l.starts::time
      and a.end_time >= l.ends::time
  )
$$;

-- Libera la reserva de quien aprende.
create or replace function private.release_hold(p_session public.sessions)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.credit_accounts
     set held_minutes = held_minutes - p_session.duration_minutes
   where owner_id = p_session.learner_id;
$$;

-- Completa una sesión: libera la reserva y paga, salvo que el par ya haya
-- superado el tope semanal de sesiones pagas.
create or replace function private.complete_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions%rowtype;
  v_paid_this_week integer;
begin
  select * into v_session from public.sessions where id = p_session_id for update;
  if v_session.status not in ('accepted', 'disputed') then
    return;
  end if;

  select count(*) into v_paid_this_week
  from public.sessions s
  where s.paid
    and s.completed_at > now() - interval '7 days'
    and ((s.teacher_id = v_session.teacher_id and s.learner_id = v_session.learner_id)
      or (s.teacher_id = v_session.learner_id and s.learner_id = v_session.teacher_id));

  perform private.release_hold(v_session);

  if v_paid_this_week < private.setting('max_paid_sessions_per_pair_per_week') then
    perform private.transfer(
      private.account_of(v_session.learner_id), private.account_of(v_session.teacher_id),
      v_session.duration_minutes, 'session_payment', v_session.id, null, null
    );
    update public.sessions set status = 'completed', completed_at = now(), paid = true where id = p_session_id;
  else
    update public.sessions set status = 'completed', completed_at = now(), paid = false where id = p_session_id;
  end if;
end;
$$;

create or replace function private.refund_session(p_session_id uuid, p_status public.session_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions%rowtype;
begin
  select * into v_session from public.sessions where id = p_session_id for update;
  if v_session.status not in ('requested', 'accepted', 'disputed') then
    return;
  end if;
  perform private.release_hold(v_session);
  update public.sessions set status = p_status where id = p_session_id;
end;
$$;

-- Pide una sesión y reserva el costo.
create or replace function public.request_session(
  p_teacher_id uuid,
  p_skill_id uuid,
  p_starts_at timestamptz,
  p_duration_minutes integer,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_learner uuid := auth.uid();
  v_account public.credit_accounts%rowtype;
  v_id uuid;
begin
  if v_learner is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not private.is_accredited(v_learner) then
    raise exception 'not_accredited' using errcode = '42501';
  end if;
  if p_teacher_id = v_learner then
    raise exception 'cannot_request_yourself';
  end if;
  if not private.is_accredited(p_teacher_id) then
    raise exception 'teacher_not_available';
  end if;
  if not exists (
    select 1 from public.user_skills us
    where us.user_id = p_teacher_id and us.skill_id = p_skill_id and us.direction = 'teach'
  ) then
    raise exception 'teacher_does_not_teach_skill';
  end if;
  if p_duration_minutes is null or p_duration_minutes not between 30 and 180 or p_duration_minutes % 30 <> 0 then
    raise exception 'invalid_duration';
  end if;
  if p_starts_at < now() + interval '1 hour' or p_starts_at > now() + interval '60 days' then
    raise exception 'invalid_start';
  end if;
  if not private.within_availability(p_teacher_id, p_starts_at, p_duration_minutes) then
    raise exception 'outside_availability';
  end if;
  if private.has_overlap(v_learner, p_starts_at, p_duration_minutes)
     or private.has_overlap(p_teacher_id, p_starts_at, p_duration_minutes) then
    raise exception 'time_conflict';
  end if;

  select * into v_account from public.credit_accounts where id = private.account_of(v_learner) for update;
  if v_account.balance_minutes - v_account.held_minutes < p_duration_minutes then
    raise exception 'insufficient_credits';
  end if;

  update public.credit_accounts set held_minutes = held_minutes + p_duration_minutes where id = v_account.id;

  insert into public.sessions (teacher_id, learner_id, skill_id, starts_at, duration_minutes, note)
  values (p_teacher_id, v_learner, p_skill_id, p_starts_at, p_duration_minutes, nullif(btrim(p_note), ''))
  returning id into v_id;

  return v_id;
end;
$$;

-- Quien enseña acepta (con link de videollamada) o rechaza.
create or replace function public.respond_session(p_session_id uuid, p_accept boolean, p_meeting_url text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions%rowtype;
begin
  select * into v_session from public.sessions where id = p_session_id for update;
  if not found or v_session.teacher_id <> auth.uid() then
    raise exception 'session_not_found' using errcode = '42501';
  end if;
  if v_session.status <> 'requested' or v_session.starts_at <= now() then
    raise exception 'invalid_state';
  end if;

  if not p_accept then
    perform private.refund_session(p_session_id, 'rejected');
    update public.sessions set responded_at = now() where id = p_session_id;
    return;
  end if;

  if p_meeting_url is null or p_meeting_url !~ '^https://[^\s]+$' or char_length(p_meeting_url) > 300 then
    raise exception 'invalid_meeting_url';
  end if;
  if private.has_overlap(v_session.teacher_id, v_session.starts_at, v_session.duration_minutes, p_session_id) then
    raise exception 'time_conflict';
  end if;

  update public.sessions
     set status = 'accepted', meeting_url = p_meeting_url, responded_at = now()
   where id = p_session_id;
end;
$$;

-- Cualquiera de las dos personas puede cancelar antes del inicio.
create or replace function public.cancel_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions%rowtype;
begin
  select * into v_session from public.sessions where id = p_session_id for update;
  if not found or auth.uid() not in (v_session.teacher_id, v_session.learner_id) then
    raise exception 'session_not_found' using errcode = '42501';
  end if;
  if v_session.status not in ('requested', 'accepted') or v_session.starts_at <= now() then
    raise exception 'invalid_state';
  end if;
  perform private.refund_session(p_session_id, 'cancelled');
  update public.sessions set cancelled_at = now(), cancelled_by = auth.uid() where id = p_session_id;
end;
$$;

-- Confirmar que la sesión se hizo (después de que termina).
create or replace function public.confirm_session(p_session_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions%rowtype;
  v_user uuid := auth.uid();
begin
  select * into v_session from public.sessions where id = p_session_id for update;
  if not found or v_user not in (v_session.teacher_id, v_session.learner_id) then
    raise exception 'session_not_found' using errcode = '42501';
  end if;
  if v_session.status <> 'accepted' then
    raise exception 'invalid_state';
  end if;
  if now() < v_session.starts_at + make_interval(mins => v_session.duration_minutes) then
    raise exception 'session_not_finished';
  end if;

  if v_user = v_session.learner_id then
    update public.sessions set learner_confirmed_at = now() where id = p_session_id;
    perform private.complete_session(p_session_id);
    return 'completed';
  end if;

  update public.sessions set teacher_confirmed_at = coalesce(teacher_confirmed_at, now()) where id = p_session_id;
  return 'waiting_for_learner';
end;
$$;

-- Avisar que la sesión no ocurrió o hubo un problema.
create or replace function public.open_dispute(p_session_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions%rowtype;
begin
  select * into v_session from public.sessions where id = p_session_id for update;
  if not found or auth.uid() not in (v_session.teacher_id, v_session.learner_id) then
    raise exception 'session_not_found' using errcode = '42501';
  end if;
  if v_session.status <> 'accepted' or now() < v_session.starts_at then
    raise exception 'invalid_state';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 10 then
    raise exception 'reason_required';
  end if;
  update public.sessions
     set status = 'disputed', disputed_at = now(), disputed_by = auth.uid(), dispute_reason = btrim(p_reason)
   where id = p_session_id;
end;
$$;

-- Moderación resuelve una disputa: paga o devuelve. Solo servidor por ahora.
create or replace function public.admin_resolve_dispute(p_session_id uuid, p_pay boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.sessions where id = p_session_id and status = 'disputed') then
    raise exception 'invalid_state';
  end if;
  if p_pay then
    perform private.complete_session(p_session_id);
  else
    perform private.refund_session(p_session_id, 'refunded');
  end if;
end;
$$;

-- Tareas periódicas: vencer pedidos, autocompletar y devolver abandonadas.
create or replace function private.process_sessions()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  for v_id in
    select s.id from public.sessions s
    where s.status = 'requested'
      and (s.created_at < now() - make_interval(hours => private.setting('request_expiry_hours')) or s.starts_at <= now())
  loop
    perform private.refund_session(v_id, 'expired');
  end loop;

  for v_id in
    select s.id from public.sessions s
    where s.status = 'accepted'
      and s.teacher_confirmed_at is not null
      and s.teacher_confirmed_at < now() - make_interval(hours => private.setting('auto_complete_hours'))
  loop
    perform private.complete_session(v_id);
  end loop;

  for v_id in
    select s.id from public.sessions s
    where s.status = 'accepted'
      and s.teacher_confirmed_at is null
      and s.starts_at + make_interval(mins => s.duration_minutes)
          < now() - make_interval(days => private.setting('abandon_days'))
  loop
    perform private.refund_session(v_id, 'refunded');
  end loop;
end;
$$;

-- Donar créditos a otra persona acreditada.
create or replace function public.donate_credits(p_to_user uuid, p_minutes integer, p_memo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from uuid := auth.uid();
  v_account public.credit_accounts%rowtype;
  v_donated integer;
begin
  if v_from is null or not private.is_accredited(v_from) then
    raise exception 'not_accredited' using errcode = '42501';
  end if;
  if p_to_user = v_from or not private.is_accredited(p_to_user) then
    raise exception 'invalid_recipient';
  end if;
  if p_minutes is null or p_minutes < 30 or p_minutes % 30 <> 0 then
    raise exception 'invalid_amount';
  end if;

  select * into v_account from public.credit_accounts where id = private.account_of(v_from) for update;

  select coalesce(sum(m.minutes), 0) into v_donated
  from public.credit_movements m
  where m.from_account = v_account.id and m.kind = 'donation' and m.created_at > now() - interval '30 days';
  if v_donated + p_minutes > private.setting('monthly_donation_limit_minutes') then
    raise exception 'donation_limit_reached';
  end if;
  if v_account.balance_minutes - v_account.held_minutes < p_minutes then
    raise exception 'insufficient_credits';
  end if;

  perform private.transfer(v_account.id, private.account_of(p_to_user), p_minutes, 'donation', null,
                           left(nullif(btrim(p_memo), ''), 200), v_from);
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilegios y RLS
-- -----------------------------------------------------------------------------

revoke all on function private.account_of(uuid) from public;
revoke all on function private.special_account(public.credit_account_kind) from public;
revoke all on function private.transfer(uuid, uuid, integer, public.credit_movement_kind, uuid, text, uuid) from public;
revoke all on function private.grant_welcome_bonus() from public;
revoke all on function private.close_credit_account() from public;
revoke all on function private.session_range(timestamptz, integer) from public;
revoke all on function private.has_overlap(uuid, timestamptz, integer, uuid) from public;
revoke all on function private.within_availability(uuid, timestamptz, integer) from public;
revoke all on function private.release_hold(public.sessions) from public;
revoke all on function private.complete_session(uuid) from public;
revoke all on function private.refund_session(uuid, public.session_status) from public;
revoke all on function private.process_sessions() from public;

alter table public.credit_accounts enable row level security;
alter table public.credit_movements enable row level security;
alter table public.availability_slots enable row level security;
alter table public.sessions enable row level security;

revoke all on public.credit_accounts, public.credit_movements, public.availability_slots, public.sessions
  from anon, authenticated;
grant select on public.credit_accounts, public.credit_movements, public.sessions to authenticated;
grant select, insert, update, delete on public.availability_slots to authenticated;
grant all on public.credit_accounts, public.credit_movements, public.availability_slots, public.sessions
  to service_role;

create policy "Cada persona ve su cuenta"
  on public.credit_accounts for select to authenticated
  using (owner_id = (select auth.uid()));

create policy "Cada persona ve sus movimientos"
  on public.credit_movements for select to authenticated
  using (
    exists (
      select 1 from public.credit_accounts a
      where a.owner_id = (select auth.uid()) and a.id in (credit_movements.from_account, credit_movements.to_account)
    )
  );

create policy "Participantes ven sus sesiones"
  on public.sessions for select to authenticated
  using ((select auth.uid()) in (teacher_id, learner_id));

create policy "Disponibilidad visible entre personas acreditadas"
  on public.availability_slots for select to authenticated
  using (
    user_id = (select auth.uid())
    or ((select private.is_accredited((select auth.uid()))) and private.is_accredited(user_id))
  );

create policy "Cada persona carga su disponibilidad"
  on public.availability_slots for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "Cada persona edita su disponibilidad"
  on public.availability_slots for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Cada persona borra su disponibilidad"
  on public.availability_slots for delete to authenticated
  using (user_id = (select auth.uid()));

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.request_session(uuid, uuid, timestamptz, integer, text)',
    'public.respond_session(uuid, boolean, text)',
    'public.cancel_session(uuid)',
    'public.confirm_session(uuid)',
    'public.open_dispute(uuid, text)',
    'public.donate_credits(uuid, integer, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;

revoke all on function public.admin_resolve_dispute(uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_resolve_dispute(uuid, boolean) to service_role;

-- -----------------------------------------------------------------------------
-- Bono para quienes ya estaban acreditados antes de esta migración
-- -----------------------------------------------------------------------------

update public.affiliations set status = status where status = 'active';

-- -----------------------------------------------------------------------------
-- Tarea periódica (pg_cron existe en Supabase; en los tests con PGlite no)
-- -----------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('process-sessions', '*/10 * * * *', 'select private.process_sessions()');
  end if;
end;
$$;
