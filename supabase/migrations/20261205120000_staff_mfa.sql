-- =============================================================================
-- CampusTime · Verificación en dos pasos obligatoria para el equipo
--
-- Todas las funciones admin_* pasan por private.require_staff. Desde ahora,
-- además del rol, exige que la sesión tenga el segundo paso verificado
-- (aal2: código TOTP de una app autenticadora). Si alguien roba la sesión
-- (cookie o token) de una persona del equipo, no puede moderar.
--
-- my_staff_role() sigue funcionando sin el segundo paso: la app lo usa para
-- mandar a la persona a configurar o verificar su código.
-- =============================================================================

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
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  return v_me;
end;
$$;

revoke all on function private.require_staff(boolean) from public;
