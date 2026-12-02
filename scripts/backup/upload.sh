#!/usr/bin/env bash
# Sube un backup cifrado a un almacenamiento compatible con S3 (Cloudflare R2)
# y borra los de más de RETENTION_DAYS días en el mismo prefijo.
#
# Uso: S3_ENDPOINT=... S3_BUCKET=... AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... \
#      scripts/backup/upload.sh <archivo .age> <prefijo, p. ej. prod/>
set -euo pipefail

file="${1:?Falta el archivo}"
prefix="${2:?Falta el prefijo}"
retention_days="${RETENTION_DAYS:-30}"
: "${S3_ENDPOINT:?Falta S3_ENDPOINT}" "${S3_BUCKET:?Falta S3_BUCKET}"
: "${AWS_ACCESS_KEY_ID:?Falta AWS_ACCESS_KEY_ID}" "${AWS_SECRET_ACCESS_KEY:?Falta AWS_SECRET_ACCESS_KEY}"

export AWS_DEFAULT_REGION=auto
# R2 no implementa los checksums que la CLI de AWS manda por defecto desde 2025.
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required
export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
s3() { aws --endpoint-url "$S3_ENDPOINT" "$@"; }

key="${prefix}$(basename "$file")"
s3 s3 cp "$file" "s3://$S3_BUCKET/$key" --only-show-errors
s3 s3 cp "$file.sha256" "s3://$S3_BUCKET/$key.sha256" --only-show-errors
size=$(s3 s3api head-object --bucket "$S3_BUCKET" --key "$key" --query ContentLength --output text)
[ "$size" = "$(stat -c %s "$file")" ] || { echo "::error::El archivo subido no tiene el tamaño esperado."; exit 1; }
echo "Subido: s3://$S3_BUCKET/$key ($size bytes)"

# Retención: borrar lo que tenga más de N días.
cutoff=$(date -u -d "$retention_days days ago" +%Y-%m-%dT%H:%M:%S)
old=$(s3 s3api list-objects-v2 --bucket "$S3_BUCKET" --prefix "$prefix" \
  --query "Contents[?LastModified<'$cutoff'].Key" --output text)
deleted=0
for old_key in $old; do
  [ "$old_key" = "None" ] && continue
  s3 s3 rm "s3://$S3_BUCKET/$old_key" --only-show-errors
  deleted=$((deleted + 1))
done
kept=$(s3 s3api list-objects-v2 --bucket "$S3_BUCKET" --prefix "$prefix" --query "length(Contents[?ends_with(Key, '.age')])" --output text)
echo "Retención de $retention_days días: $deleted archivos borrados, $kept backups guardados."
{
  echo "### Backup subido"
  echo
  echo "- Archivo: \`$key\` ($size bytes)"
  echo "- Backups guardados en \`$prefix\`: $kept (se borran a los $retention_days días)"
} >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"
