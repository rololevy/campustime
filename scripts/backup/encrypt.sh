#!/usr/bin/env bash
# Empaqueta y cifra un backup con age para una clave pública.
# Solo la clave privada (que no está en GitHub ni en el almacenamiento) puede descifrarlo.
#
# Uso: scripts/backup/encrypt.sh <carpeta> <clave pública age> <archivo de salida>
set -euo pipefail

dir="${1:?Falta la carpeta del backup}"
recipient="${2:?Falta la clave pública}"
output="${3:?Falta el archivo de salida}"

case "$recipient" in
  age1*) ;;
  *) echo "::error::La clave pública no parece de age (tiene que empezar con age1)."; exit 1 ;;
esac

tar -C "$dir" -czf - . | age --encrypt --recipient "$recipient" --output "$output"

# Verificaciones: el archivo es age y no quedó texto plano de la base.
head -c 21 "$output" | grep -q "age-encryption.org/v1" || { echo "::error::El archivo no tiene el encabezado de age."; exit 1; }
if grep -aq "COPY \"public\"" "$output"; then
  echo "::error::El archivo cifrado contiene texto plano."
  exit 1
fi

sha256sum "$output" | awk '{ print $1 }' > "$output.sha256"
ls -l "$output"
