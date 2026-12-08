-- =============================================================================
-- CampusTime · Uso del plan gratuito en el panel
--
-- El plan pide revisar los cupos cada semana. Esto junta lo que se puede medir
-- desde la base: tamaño de la base y de los archivos, personas activas y las
-- tablas que más crecen. (La transferencia, Realtime y los emails de Brevo se
-- miran en sus paneles.) Lo ve todo el equipo.
-- =============================================================================

create or replace function public.admin_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_storage bigint;
  v_active bigint;
  v_sign_ins bigint;
  v_tables jsonb;
begin
  perform private.require_staff();

  -- Storage y last_sign_in_at existen en Supabase (en los tests con PGlite, no).
  if to_regclass('storage.objects') is not null then
    execute 'select coalesce(sum((metadata->>''size'')::bigint), 0) from storage.objects' into v_storage;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'auth' and table_name = 'users' and column_name = 'last_sign_in_at') then
    execute 'select count(*) filter (where last_sign_in_at > now() - interval ''30 days''),
                    count(*) filter (where last_sign_in_at > now() - interval ''1 day'')
               from auth.users' into v_active, v_sign_ins;
  end if;

  select jsonb_agg(jsonb_build_object('name', t.name, 'bytes', t.bytes) order by t.bytes desc) into v_tables
  from (
    select c.relname::text as name, pg_total_relation_size(c.oid) as bytes
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by pg_total_relation_size(c.oid) desc
    limit 5
  ) t;

  return jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'storage_bytes', v_storage,
    'active_30d', v_active,
    'sign_ins_24h', v_sign_ins,
    'largest_tables', coalesce(v_tables, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_usage() from public, anon;
grant execute on function public.admin_usage() to authenticated, service_role;
