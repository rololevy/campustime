-- =============================================================================
-- CampusTime · Ajuste de créditos auditado (panel, solo admin)
--
-- Para corregir errores sin tocar la base a mano: sumar o quitar créditos a
-- una persona con un motivo. Es un movimiento más del libro mayor (contra la
-- cuenta del sistema, así la suma de saldos sigue en cero), el motivo lo ve la
-- persona en su historial y queda en el registro del equipo. Nadie se ajusta
-- a sí mismo y no se puede dejar a nadie con menos que lo reservado.
-- =============================================================================

-- Buscar a quién ajustar: por nombre, o por email exacto (de ingreso o
-- institucional) sin mostrar ningún email.
create or replace function public.admin_find_people(p_query text)
returns table (user_id uuid, display_name text, institutions text, balance_minutes integer, held_minutes integer, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := btrim(coalesce(p_query, ''));
begin
  perform private.require_staff(true);
  if char_length(v_query) < 2 then
    return;
  end if;

  return query
  select p.id,
         coalesce(nullif(btrim(p.display_name), ''), 'Sin nombre'),
         (select string_agg(distinct coalesce(i.short_name, i.name), ', ')
            from public.affiliations a join public.institutions i on i.id = a.institution_id
           where a.user_id = p.id and a.status = 'active'),
         coalesce(c.balance_minutes, 0),
         coalesce(c.held_minutes, 0),
         p.created_at
  from public.profiles p
  left join public.credit_accounts c on c.owner_id = p.id
  where case
          when position('@' in v_query) > 0 then
            exists (select 1 from auth.users u where u.id = p.id and lower(u.email) = lower(v_query))
            or exists (select 1 from public.affiliations a where a.user_id = p.id and a.email = lower(v_query))
          else
            private.normalize_text(p.display_name) like '%' || private.normalize_text(v_query) || '%'
        end
  order by p.display_name, p.created_at
  limit 20;
end;
$$;

-- La cuenta de una persona: saldo, reservado y últimos movimientos.
create or replace function public.admin_credit_account(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  perform private.require_staff(true);
  select c.id into v_account from public.credit_accounts c where c.owner_id = p_user_id;

  return (
    select jsonb_build_object(
      'user_id', p.id,
      'display_name', coalesce(nullif(btrim(p.display_name), ''), 'Sin nombre'),
      'suspended', p.suspended_at is not null,
      'balance_minutes', coalesce(c.balance_minutes, 0),
      'held_minutes', coalesce(c.held_minutes, 0),
      'movements', coalesce((
        select jsonb_agg(m order by m.created_at desc)
        from (
          select mv.kind, mv.minutes, mv.memo, mv.created_at, mv.to_account = v_account as incoming
          from public.credit_movements mv
          where v_account is not null and v_account in (mv.from_account, mv.to_account)
          order by mv.created_at desc
          limit 15
        ) m
      ), '[]'::jsonb)
    )
    from public.profiles p
    left join public.credit_accounts c on c.owner_id = p.id
    where p.id = p_user_id
  );
end;
$$;

-- Suma (minutos positivos) o quita (negativos) créditos con un motivo.
create or replace function public.admin_adjust_credits(p_user_id uuid, p_minutes integer, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_staff(true);
  v_reason text := btrim(coalesce(p_reason, ''));
  v_account uuid;
  v_balance integer;
  v_held integer;
begin
  if p_user_id = v_me then
    raise exception 'invalid_target';
  end if;
  if p_minutes is null or p_minutes = 0 or abs(p_minutes) > 1200 or p_minutes % 30 <> 0 then
    raise exception 'invalid_amount';
  end if;
  if char_length(v_reason) < 5 then
    raise exception 'reason_required';
  end if;
  if char_length(v_reason) > 200 then
    raise exception 'reason_too_long';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'not_found';
  end if;

  v_account := private.account_of(p_user_id);
  select c.balance_minutes, c.held_minutes into v_balance, v_held
  from public.credit_accounts c where c.id = v_account for update;

  if p_minutes > 0 then
    perform private.transfer(private.special_account('system'), v_account, p_minutes, 'adjustment', null, v_reason, v_me);
  else
    if v_balance - v_held < abs(p_minutes) then
      raise exception 'insufficient_credits';
    end if;
    perform private.transfer(v_account, private.special_account('system'), abs(p_minutes), 'adjustment', null, v_reason, v_me);
  end if;

  perform private.audit(v_me, 'credits_adjusted', 'profile', p_user_id,
                        jsonb_build_object('minutes', p_minutes, 'reason', v_reason));

  select c.balance_minutes, c.held_minutes into v_balance, v_held from public.credit_accounts c where c.id = v_account;
  return jsonb_build_object('balance_minutes', v_balance, 'held_minutes', v_held);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.admin_find_people(text)',
    'public.admin_credit_account(uuid)',
    'public.admin_adjust_credits(uuid, integer, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end;
$$;
