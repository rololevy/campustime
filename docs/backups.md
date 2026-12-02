# Backups de la base

El plan gratuito de Supabase no tiene backups descargables. Por eso un workflow de GitHub Actions (`.github/workflows/backup.yml`) hace uno cada noche.

## Qué hace cada noche (03:17, hora de Argentina)

1. **Vuelca producción** con la CLI de Supabase por el pooler (`aws-0-sa-east-1.pooler.supabase.com`, modo sesión). La conexión directa es solo IPv6 y los runners de GitHub no la soportan. Genera:
   - `roles.sql`: roles propios;
   - `schema.sql`: esquema de la app;
   - `data.sql`: datos de todas las tablas, incluidos los usuarios de Auth;
   - `row-counts.tsv` y `manifest.txt`: filas por tabla y metadatos.
2. **Simulacro de restauración:**
   - levanta un Supabase limpio en el runner, con las migraciones del repo;
   - vacía sus tablas y carga los datos;
   - verifica que **cada tabla tenga las mismas filas** que el volcado, que **los saldos sumen 0**, que las reservas coincidan con las sesiones abiertas y que no haya perfiles sin usuario.

   Si las tablas de la app (`public`, `private`) no coinciden con las migraciones, falla. Las diferencias de versión de Auth o Storage solo generan avisos.
3. **Cifra con age** usando la clave pública (`vars.BACKUP_AGE_RECIPIENT`). Solo la clave privada, que no está en GitHub ni en R2, puede descifrarlo.
4. **Sube a Cloudflare R2**, en `prod/campustime-prod-AAAA-MM-DDTHHMMZ.tar.gz.age` junto con su `.sha256`, y **borra los de más de 30 días**.
5. **Borra del runner los archivos sin cifrar.** Nunca se guardan como artifact, porque el repo es público.

Si algo falla, GitHub manda un email y el run queda en rojo en **Actions → Backup de la base**.

Además:
- en los **PR** que tocan el workflow o `scripts/backup/`, corre contra **staging** y no sube nada;
- a mano: **Actions → Backup de la base → Run workflow**, eligiendo `prod` o `staging`.

> GitHub desactiva los workflows programados si el repo pasa 60 días sin actividad. Si eso pasa, se reactivan desde la pestaña Actions.

## Configuración

| Dónde | Nombre | Qué es |
|---|---|---|
| Variable | `BACKUP_AGE_RECIPIENT` | Clave pública de age (`age1…`) |
| Variable | `BACKUP_S3_ENDPOINT` | `https://<id de cuenta>.r2.cloudflarestorage.com` |
| Variable | `BACKUP_S3_BUCKET` | Nombre del bucket de R2 |
| Secreto | `BACKUP_S3_ACCESS_KEY_ID` | Token de R2 con "Object Read & Write" solo sobre ese bucket |
| Secreto | `BACKUP_S3_SECRET_ACCESS_KEY` | Su secreto |
| Secretos que ya existían | `SUPABASE_DB_PASSWORD_PROD` y `SUPABASE_DB_PASSWORD_STAGING` | Contraseñas de las bases |
| Variables que ya existían | `SUPABASE_PROJECT_REF_PROD` y `SUPABASE_PROJECT_REF_STAGING` | Referencias de los proyectos |

La **clave privada** de age (`AGE-SECRET-KEY-…`) se guarda en un gestor de contraseñas. Si se pierde, los backups no se pueden descifrar. En ese caso, generá un par nuevo y reemplazá `BACKUP_AGE_RECIPIENT`; los backups viejos quedan ilegibles y vencen solos a los 30 días.

## Cómo restaurar

1. **Descargar el backup.** En Cloudflare, andá a R2 → bucket → `prod/` y bajá el `.tar.gz.age` más reciente. Si querés comprobar el archivo, compará con su `.sha256`: `sha256sum archivo.tar.gz.age`.
2. **Descifrar y descomprimir.** Instalá age: en Windows con `winget install FiloSottile.age`; en Linux o Mac con `apt install age` o `brew install age`. Después:

   ```bash
   age --decrypt --identity clave-privada.txt campustime-prod-....tar.gz.age > backup.tar.gz
   mkdir backup && tar -xzf backup.tar.gz -C backup
   ```
3. **Crear el destino.** Lo normal es un **proyecto nuevo** de Supabase en `sa-east-1`. Usá su cadena de conexión del pooler en modo sesión.
4. **Cargar roles, esquema y datos**, con los triggers desactivados durante la carga:

   ```bash
   psql "postgresql://postgres.<ref>:<contraseña>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres" \
     --single-transaction --variable ON_ERROR_STOP=1 \
     --file backup/roles.sql --file backup/schema.sql \
     --command 'SET session_replication_role = replica' \
     --file backup/data.sql
   ```
5. **Revisar la configuración del proyecto nuevo:**
   - Auth: Google, SMTP de Brevo y URLs de redirección;
   - Realtime: la tabla `messages` en la publicación;
   - pg_cron: la tarea `process-sessions`.

   Después, actualizá las variables de Vercel (`SUPABASE_URL`, claves) y de GitHub (`SUPABASE_PROJECT_REF_PROD`, `SUPABASE_DB_PASSWORD_PROD`).
6. **Verificar:** la suma de saldos tiene que dar 0. Entrá con una cuenta y revisá sesiones, mensajes y créditos.

## Simulacro mensual (manual)

El workflow ya prueba cada noche que los datos se pueden restaurar. Lo único que no puede probar es **descifrar**, porque no tiene la clave privada. Una vez por mes:

1. Bajá el backup más reciente de R2.
2. Descifralo con tu clave privada, como en el paso 2 de arriba.
3. Comprobá que `backup/manifest.txt` tenga la fecha de ese día y que `tables=` y `rows=` sean razonables.
4. Borrá los archivos descifrados.
