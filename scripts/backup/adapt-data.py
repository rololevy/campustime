"""Ajusta un volcado de datos (COPY) a las columnas de la base donde se va a cargar.

Solo para el simulacro de restauración: el Supabase local de la CLI puede tener
una versión de Auth o Storage más vieja que la de producción (columnas o tablas
nuevas). En una restauración real a un proyecto nuevo de Supabase no hace falta.

Para los esquemas de la app (public, private) no se tolera ninguna diferencia:
significaría que las migraciones no reflejan producción.

Uso: python3 adapt-data.py <data.sql> <columnas-locales.json> <salida.sql> <tablas-cargadas.tsv>
Sale con código 2 si hay diferencias en los esquemas de la app.
"""

import json
import re
import sys

APP_SCHEMAS = {"public", "private"}
COPY_RE = re.compile(r'^COPY "([^"]+)"\."([^"]+)" \((.*)\) FROM stdin;$')


def main() -> int:
    data_path, columns_path, out_path, loaded_path = sys.argv[1:5]
    with open(columns_path, encoding="utf8") as f:
        local = {table: set(columns) for table, columns in json.load(f).items()}

    app_problems: list[str] = []
    loaded: list[str] = []
    mode = None  # None | "skip" | lista de índices a conservar

    with open(data_path, encoding="utf8") as src, open(out_path, "w", encoding="utf8") as out:
        for line in src:
            if mode is None:
                match = COPY_RE.match(line.rstrip("\n"))
                if not match:
                    out.write(line)
                    continue
                schema, table, raw_columns = match.groups()
                key = f"{schema}.{table}"
                columns = [c.strip().strip('"') for c in raw_columns.split(",")]
                if key not in local:
                    message = f"{key}: la tabla no existe en la base local"
                    (app_problems.append(message) if schema in APP_SCHEMAS else print(f"::warning::{message}; se saltea."))
                    mode = "skip"
                    continue
                keep = [i for i, column in enumerate(columns) if column in local[key]]
                dropped = [column for column in columns if column not in local[key]]
                if dropped:
                    message = f"{key}: columnas que no existen en la base local: {', '.join(dropped)}"
                    (app_problems.append(message) if schema in APP_SCHEMAS else print(f"::warning::{message}; se omiten."))
                quoted = ", ".join(f'"{columns[i]}"' for i in keep)
                out.write(f'COPY "{schema}"."{table}" ({quoted}) FROM stdin;\n')
                loaded.append(f'"{schema}"."{table}"')
                mode = keep
                continue

            if line.rstrip("\n") == "\\.":
                if mode != "skip":
                    out.write(line)
                mode = None
                continue
            if mode == "skip":
                continue
            # En el formato texto de COPY los tabs dentro de un valor van escapados (\t).
            fields = line.rstrip("\n").split("\t")
            out.write("\t".join(fields[i] for i in mode) + "\n")

    with open(loaded_path, "w", encoding="utf8") as f:
        f.write("\n".join(loaded) + ("\n" if loaded else ""))

    for problem in app_problems:
        print(f"::error::{problem}")
    return 2 if app_problems else 0


if __name__ == "__main__":
    sys.exit(main())
