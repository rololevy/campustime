#!/usr/bin/env bash
# Simulacro de restauración: carga los datos del volcado en un Supabase local
# limpio (con el esquema de las migraciones) y verifica que quede igual.
#
# Uso: scripts/backup/restore-check.sh <carpeta del backup>
# Necesita `supabase start` corriendo (Postgres en 127.0.0.1:54322).
set -euo pipefail

dir="${1:?Falta la carpeta del backup}"
local_url="${LOCAL_DB_URL:-postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres}"
summary="${GITHUB_STEP_SUMMARY:-/dev/stdout}"

sql() { psql "$local_url" -v ON_ERROR_STOP=1 -X -q "$@"; }

tables=$(cut -f1 "$dir/row-counts.tsv" | paste -sd, -)
if [ -z "$tables" ]; then
  echo "::error::El volcado no tiene tablas con datos."
  exit 1
fi

# 1. Vaciar las tablas del volcado (las migraciones cargan datos iniciales).
sql -c "truncate $tables cascade"

# 2. Cargar los datos como en una restauración real: sin disparar triggers.
sql --single-transaction -c "set session_replication_role = replica" -f "$dir/data.sql"

# 3. Filas por tabla: tienen que coincidir con el volcado.
failed=0
checked=0
while IFS=$'\t' read -r table expected; do
  actual=$(sql -At -c "select count(*) from $table")
  checked=$((checked + 1))
  if [ "$actual" != "$expected" ]; then
    echo "::error::$table: el volcado tiene $expected filas y quedaron $actual."
    failed=1
  fi
done < "$dir/row-counts.tsv"

# 4. Invariantes de CampusTime.
ledger=$(sql -At -c "select coalesce(sum(balance_minutes), 0) from public.credit_accounts")
held=$(sql -At -c "
  select count(*) from public.credit_accounts a
  where a.kind = 'user'
    and a.held_minutes <> coalesce((select sum(s.duration_minutes) from public.sessions s
                                     where s.learner_id = a.owner_id and s.status in ('requested', 'accepted', 'disputed')), 0)")
orphans=$(sql -At -c "select count(*) from public.profiles p where not exists (select 1 from auth.users u where u.id = p.id)")
[ "$ledger" = "0" ] || { echo "::error::La suma de saldos restaurada es $ledger (tiene que ser 0)."; failed=1; }
[ "$held" = "0" ] || { echo "::error::$held cuentas con reservas que no coinciden con sus sesiones abiertas."; failed=1; }
[ "$orphans" = "0" ] || { echo "::error::$orphans perfiles sin usuario de Auth."; failed=1; }

# Resumen sin datos personales.
count() { sql -At -c "select count(*) from $1"; }
{
  echo "### Simulacro de restauración"
  echo
  echo "| Verificación | Resultado |"
  echo "|---|---|"
  echo "| Tablas comparadas | $checked |"
  echo "| Filas restauradas | $(awk -F '\t' '{ t += $2 } END { print t + 0 }' "$dir/row-counts.tsv") |"
  echo "| Usuarios · perfiles | $(count auth.users) · $(count public.profiles) |"
  echo "| Sesiones · mensajes · reseñas | $(count public.sessions) · $(count public.messages) · $(count public.reviews) |"
  echo "| Suma de saldos | $ledger |"
  echo "| Reservas que no coinciden | $held |"
  echo "| Resultado | $([ "$failed" = 0 ] && echo "✅ igual al origen" || echo "❌ con diferencias") |"
} >> "$summary"

exit "$failed"
