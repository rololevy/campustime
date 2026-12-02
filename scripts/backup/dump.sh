#!/usr/bin/env bash
# Vuelca roles, esquema y datos de un proyecto de Supabase a una carpeta.
#
# Se conecta por el pooler en modo sesión (IPv4): la conexión directa de
# Supabase es solo IPv6 y los runners de GitHub no la soportan.
#
# Uso: REF=... DB_PASSWORD=... POOLER_HOST=... scripts/backup/dump.sh <carpeta>
set -euo pipefail

out="${1:?Falta la carpeta de salida}"
: "${REF:?Falta REF}" "${DB_PASSWORD:?Falta DB_PASSWORD}" "${POOLER_HOST:?Falta POOLER_HOST}"
mkdir -p "$out"

encoded_password=$(python3 -c 'import os, urllib.parse; print(urllib.parse.quote(os.environ["DB_PASSWORD"], safe=""))')
# Que la contraseña codificada tampoco aparezca nunca en los logs.
[ -n "${GITHUB_ACTIONS:-}" ] && echo "::add-mask::$encoded_password"
db_url="postgresql://postgres.${REF}:${encoded_password}@${POOLER_HOST}:5432/postgres"

supabase db dump --remote="$db_url" --role-only -f "$out/roles.sql"
supabase db dump --remote="$db_url" -f "$out/schema.sql"
supabase db dump --remote="$db_url" --data-only --use-copy -f "$out/data.sql"

# Filas por tabla según el volcado: la prueba de restauración las compara.
awk '
  /^COPY / { table = $2; rows = 0; inside = 1; next }
  inside && /^\\\.$/ { print table "\t" rows; inside = 0; next }
  inside { rows++ }
' "$out/data.sql" > "$out/row-counts.tsv"

{
  echo "project_ref=$REF"
  echo "created_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "supabase_cli=$(supabase --version)"
  echo "tables=$(wc -l < "$out/row-counts.tsv")"
  echo "rows=$(awk -F '\t' '{ total += $2 } END { print total + 0 }' "$out/row-counts.tsv")"
} > "$out/manifest.txt"

ls -l "$out"
cat "$out/manifest.txt"
