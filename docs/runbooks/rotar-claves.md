# Rotar claves

Cuándo rotar:

- **Enseguida:** si una clave apareció donde no debía. Por ejemplo, en el repo (aunque la borres, ya es pública), en un chat, en una captura, en un log o en la máquina de alguien que ya no es del equipo.
- **Por las dudas:** una vez por año, y cuando alguien deja el equipo.

## La regla: primero la nueva, después borrar la vieja

1. Crear la clave nueva sin borrar la vieja.
2. Cargarla donde se usa (Vercel, GitHub o el panel del proveedor).
3. **Redeployar** si es una variable de Vercel. Los cambios de variables no se aplican a un deploy que ya está corriendo. Las `NEXT_PUBLIC_…` quedan fijas en el build, así que hace falta un build nuevo: Deployments → el último → Redeploy.
4. Verificar que todo anda (ver [Cómo verificar](#cómo-verificar)).
5. Recién ahí, **borrar o revocar la vieja**.

Si la clave se filtró, el orden es el mismo pero sin esperar: un minuto con la app caída es mejor que dejar una clave filtrada activa.

## Inventario

| Clave | Dónde se usa | Dónde se genera | Si se filtra… |
|---|---|---|---|
| Clave secreta de Supabase (`sb_secret_…`) | Vercel: `SUPABASE_SECRET_KEY` | Supabase → Project Settings → API Keys | **Grave:** saltea RLS, da acceso a toda la base |
| Claves legacy de Supabase (`anon`, `service_role`) | En ningún lado: **desactivadas** en prod y staging desde el 2026-12-04 | Supabase → Project Settings → API Keys → Legacy | Desactivadas, Supabase las rechaza. Si alguien las reactiva, `service_role` vuelve a ser tan grave como la secreta |
| Contraseña de la base | GitHub: `SUPABASE_DB_PASSWORD_PROD` / `_STAGING` (backups) | Supabase → Project Settings → Database | **Grave:** acceso directo a Postgres |
| Token de acceso de la CLI de Supabase | La máquina de quien desarrolla (`supabase login`) | supabase.com → Account → Access Tokens | **Grave:** maneja todos los proyectos de la cuenta |
| Clave API de Brevo | Vercel: `BREVO_API_KEY` (avisos por mail) | Brevo → SMTP & API → API Keys | Mandar mails como CampusTime y gastar el cupo |
| Clave SMTP de Brevo | Supabase Auth (códigos de ingreso), en prod y staging | Brevo → SMTP & API → SMTP | Lo mismo, desde el SMTP |
| Secreto de Turnstile | Vercel: `TURNSTILE_SECRET_KEY` y Supabase Auth → Attack Protection | Cloudflare → Turnstile → el widget | Saltear la protección anti-bots |
| Claves VAPID (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`) | Vercel (notificaciones push) | `npx web-push generate-vapid-keys`, en tu máquina | Con la privada se pueden mandar avisos a los dispositivos suscriptos (haciéndose pasar por CampusTime) |
| Secreto de los cron jobs (`CRON_SECRET`) | Vercel (lo manda el cron diario de recordatorios) | Se inventa: largo y al azar, desde el gestor de contraseñas | Disparar los recordatorios a mano: no duplica mails (cada clase se recuerda una vez), pero conviene rotarlo |
| Secreto de OAuth de Google | Supabase Auth → Providers → Google | Google Cloud Console (cuenta del proyecto) → Credentials | Hacerse pasar por la app ante Google |
| Token de Sentry (`SENTRY_AUTH_TOKEN`) | Vercel (subida de source maps) | Sentry → Settings → Auth Tokens | Subir archivos o leer datos del proyecto en Sentry |
| DSN de Sentry | Vercel: `NEXT_PUBLIC_SENTRY_DSN` | Sentry → Project → Client Keys | Es pública. Solo se rota si alguien manda basura y gasta el cupo |
| Token de R2 | GitHub: `BACKUP_S3_ACCESS_KEY_ID` y `BACKUP_S3_SECRET_ACCESS_KEY` | Cloudflare → R2 → API Tokens | Leer o borrar los backups (cifrados) |
| Clave privada de age | **Solo** en el gestor de contraseñas | `age-keygen` | Descifrar los backups de R2 |
| Clave publicable de Supabase (`sb_publishable_…`) | Vercel: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API Keys | Es pública y respeta RLS. Solo se rota si hay abuso |

Además están las **cuentas** del proyecto: GitHub, Vercel, Supabase, Cloudflare, Brevo, Sentry y la cuenta de Google del proyecto. Todas tienen que tener verificación en dos pasos. Si una se compromete, cambiá la contraseña, cerrá sus sesiones y rotá todas las claves que esa cuenta puede ver.

## Paso a paso

### Clave secreta de Supabase

1. Supabase (prod) → Project Settings → API Keys → **Create new secret key**.
2. Vercel → Settings → Environment Variables → `SUPABASE_SECRET_KEY` (Production) → pegar la nueva → **Redeploy**.
3. Verificar que `https://campustime.com.ar/api/health` responda `{"status":"ok"}`, porque esa ruta usa esta clave.
4. Supabase → API Keys → la clave vieja → **Delete**.
5. Para staging, lo mismo con la variable de Preview y el proyecto de staging.

Si se filtró, revisá además el registro (`/admin/registro`) y los logs de Supabase. Seguí el [runbook de incidentes](incidente-datos-personales.md), porque alguien pudo leer la base.

### Claves legacy (`anon` y `service_role`)

Son JWT firmados con el secreto legacy del proyecto. Ya no se pueden rotar: se desactivan.

**Estado:** desactivadas en staging y en prod el 2026-12-04. Una llamada con cualquiera de las dos recibe un 401 con el código `UNAUTHORIZED_DISABLED_LEGACY_KEY`. Si un proyecto nuevo (por ejemplo, después de [restaurar un proyecto pausado](proyecto-pausado.md#después-de-los-90-días)) vuelve a tenerlas activas, se desactivan así:

1. Confirmá que nada las usa:
   - en Vercel, `SUPABASE_SECRET_KEY` empieza con `sb_secret_` y la publicable con `sb_publishable_`;
   - en Supabase → Logs → API Gateway, los pedidos de la app llevan esas claves y no un JWT con rol `anon` o `service_role`.
2. Supabase → Project Settings → API Keys → **Disable JWT-based API keys**. Primero en staging, después en prod.
3. Verificá `/api/health`, el ingreso y el chat. Si algo falla, el mismo botón las vuelve a activar.

Si alguna vez se filtró la `service_role`, además de desactivarla hay que revocar el secreto JWT legacy. Supabase lo explica en ["Rotate a leaked or compromised API key"](https://supabase.com/docs/guides/security/rotate-leaked-api-keys).

### Contraseña de la base

La app no la usa (habla con Supabase por la API); solo la usan los backups.

1. Supabase → Project Settings → Database → **Reset database password**. Generala larga y guardala en el gestor.
2. GitHub → Settings → Secrets → `SUPABASE_DB_PASSWORD_PROD` (o `_STAGING`).
3. Actions → **Backup de la base** → Run workflow (`prod`). Tiene que terminar en verde.

### Token de la CLI de Supabase

1. supabase.com → Account → Access Tokens → revocar el token de esa máquina.
2. En la máquina: `npx supabase login` (genera uno nuevo).

### Brevo (API y SMTP)

1. Brevo → SMTP & API → crear una **clave API** nueva → Vercel `BREVO_API_KEY` → Redeploy.
2. Brevo → SMTP & API → SMTP → crear una **clave SMTP** nueva → Supabase (prod y staging) → Authentication → Emails → SMTP Settings → contraseña.
3. Verificar dos cosas:
   - pedir un código de ingreso (usa el SMTP);
   - mandar un comentario desde `/comentarios` y responderlo desde el panel (usa la API: tiene que llegar el mail de respuesta).
4. Borrar las claves viejas en Brevo.

### Turnstile

1. Cloudflare → Turnstile → el widget → **Rotate secret key**.
2. Cargar el secreto nuevo en Vercel (`TURNSTILE_SECRET_KEY`), redeployar, y en Supabase (prod y staging) → Authentication → Attack Protection → Captcha.
3. Verificar dos cosas:
   - pedir un código de ingreso;
   - anotarse en la lista de espera con un email de prueba (si la portada todavía la muestra).

### Claves VAPID (notificaciones push)

1. En tu máquina: `npx web-push generate-vapid-keys`. Guardá la privada en el gestor.
2. Vercel → Settings → Environment Variables → `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` (Production) → **Redeploy**.
3. Las suscripciones viejas quedan atadas a la clave anterior. Cada dispositivo se vuelve a suscribir solo la próxima vez que se abre la app (ver `PushSync`); hasta entonces no recibe avisos. Las que el servicio rechaza se borran solas.
4. Verificar: en `/cuenta`, activar y "Mandarme una de prueba".

### Secreto de los cron jobs

1. Generá uno nuevo en el gestor de contraseñas (largo y al azar).
2. Vercel → Settings → Environment Variables → `CRON_SECRET` (Production) → pegar el nuevo → **Redeploy**. El cron usa siempre el valor vigente, así que no hay que tocar nada más.
3. Verificar: `curl -i https://campustime.com.ar/api/jobs/recordatorios` sin el header tiene que responder 401.

### OAuth de Google

1. Google Cloud Console (con la cuenta del proyecto) → APIs & Services → Credentials → el cliente OAuth → **Add secret**.
2. Supabase (prod) → Authentication → Providers → Google → Client Secret → guardar.
3. Verificar que funcione "Entrar con Google".
4. En Google Cloud, deshabilitar y borrar el secreto viejo.

### Sentry

- **Token** (`SENTRY_AUTH_TOKEN`):
  1. Sentry → Settings → Auth Tokens → crear uno con los mismos permisos.
  2. Cargarlo en Vercel y redeployar. El build tiene que subir los source maps sin error.
  3. Revocar el token viejo.
- **DSN** (solo si hay abuso):
  1. Sentry → Project → Client Keys → crear una nueva.
  2. Cargarla en Vercel en `NEXT_PUBLIC_SENTRY_DSN` y redeployar.
  3. Desactivar la vieja.
  4. Probar con los botones de prueba de `/admin`.

### R2 (backups)

1. Cloudflare → R2 → API Tokens → crear un token con **Object Read & Write** solo sobre el bucket de backups.
2. Cargarlo en GitHub, en `BACKUP_S3_ACCESS_KEY_ID` y `BACKUP_S3_SECRET_ACCESS_KEY`.
3. Correr el workflow de backup a mano. Tiene que subir el archivo.
4. Borrar el token viejo.

### Clave de age (backups)

1. `age-keygen -o nueva.txt`. Guardá la privada en el gestor de contraseñas y **borrá el archivo**.
2. GitHub → Variables → `BACKUP_AGE_RECIPIENT` → la clave pública nueva (`age1…`).
3. **Guardá también la privada vieja** hasta que venzan los backups cifrados con ella (30 días).
4. Corré el backup a mano y probá descifrarlo con la clave nueva (ver el [simulacro](../backups.md#simulacro-mensual-manual)).

## Cómo verificar

Después de cualquier rotación, en producción:

- [ ] `https://campustime.com.ar/api/health` responde `{"status":"ok"}`.
- [ ] Entrar con código por email y con Google.
- [ ] Abrir un chat: los mensajes llegan en vivo.
- [ ] En `/admin`, mandar el error de prueba a Sentry.
- [ ] El próximo backup nocturno, o uno a mano, termina en verde.

Anotá en el gestor de contraseñas la fecha de cada rotación.
