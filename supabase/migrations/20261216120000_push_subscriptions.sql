-- =============================================================================
-- CampusTime · Notificaciones push (PWA)
--
-- Cada dispositivo en el que la persona activa las notificaciones guarda su
-- suscripción (la URL del servicio de push del navegador y las claves para
-- cifrar). El servidor manda avisos cifrados de mensajes nuevos y de cambios
-- en las clases; el servicio de push no puede leerlos.
--
-- Solo se aceptan URLs de los servicios de push conocidos (Google, Mozilla,
-- Apple, Microsoft): así nadie puede hacer que el servidor mande pedidos a una
-- dirección cualquiera.
-- =============================================================================

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (
    char_length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'
  ),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,32}=*$'),
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failures smallint not null default 0
);

comment on table public.push_subscriptions is
  'Dispositivos con notificaciones push activadas: la URL del servicio de push y las claves para cifrar los avisos.';

create index push_subscriptions_user_idx on public.push_subscriptions (user_id, created_at desc);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant all on public.push_subscriptions to service_role;

-- -----------------------------------------------------------------------------
-- La persona: activar y desactivar en un dispositivo
-- -----------------------------------------------------------------------------

-- Guarda (o actualiza) la suscripción de este dispositivo. Si el dispositivo
-- estaba asociado a otra cuenta (otra persona entró en el mismo navegador),
-- pasa a la actual. Como mucho 10 dispositivos por persona: se van los más viejos.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (v_me, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        created_at = now(), failures = 0;

  delete from public.push_subscriptions s
   where s.user_id = v_me
     and s.id not in (select k.id from public.push_subscriptions k where k.user_id = v_me order by k.created_at desc limit 10);
exception
  when check_violation then
    raise exception 'invalid_subscription';
end;
$$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions s where s.endpoint = p_endpoint and s.user_id = auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- El servidor: a quién mandar y qué pasó con cada envío
-- -----------------------------------------------------------------------------

-- Dispositivos de esas personas (salteando las suspendidas).
create or replace function public.push_targets(p_user_ids uuid[])
returns table (user_id uuid, endpoint text, p256dh text, auth text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id, s.endpoint, s.p256dh, s.auth
  from public.push_subscriptions s
  join public.profiles p on p.id = s.user_id
  where s.user_id = any (p_user_ids) and p.suspended_at is null;
$$;

-- Resultado de cada envío: si el servicio dice que la suscripción ya no existe
-- (el navegador la borró), se borra; después de 5 fallas seguidas, también.
create or replace function public.record_push_results(p_delivered text[], p_gone text[], p_failed text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.push_subscriptions s set last_success_at = now(), failures = 0 where s.endpoint = any (coalesce(p_delivered, '{}'));
  delete from public.push_subscriptions s where s.endpoint = any (coalesce(p_gone, '{}'));
  update public.push_subscriptions s set failures = s.failures + 1 where s.endpoint = any (coalesce(p_failed, '{}'));
  delete from public.push_subscriptions s where s.failures >= 5;
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilegios
-- -----------------------------------------------------------------------------

revoke all on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated, service_role;
revoke all on function public.delete_push_subscription(text) from public, anon;
grant execute on function public.delete_push_subscription(text) to authenticated, service_role;

revoke all on function public.push_targets(uuid[]) from public, anon, authenticated;
grant execute on function public.push_targets(uuid[]) to service_role;
revoke all on function public.record_push_results(text[], text[], text[]) from public, anon, authenticated;
grant execute on function public.record_push_results(text[], text[], text[]) to service_role;
