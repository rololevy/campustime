# Proyecto pausado (Supabase)

En el plan gratuito, Supabase **pausa** un proyecto si su base tiene muy poca actividad durante una semana. Con el proyecto pausado, el sitio público carga, pero no se puede ingresar ni usar la app.

## Cómo te das cuenta

- **Supabase te manda un mail** a la cuenta dueña del proyecto: primero un aviso y después la confirmación de la pausa.
- **`https://campustime.com.ar/api/health` responde 503** (`{"status":"error"}`) y avisa el monitor de uptime, si está configurado.
- **Las personas no pueden entrar.** El error de "no pudimos…" aparece también en Sentry.
- **En el dashboard,** el proyecto figura como *Paused*.

## Prevención

- **Monitor de uptime** (por ejemplo, UptimeRobot) consultando `/api/health` cada 5 minutos. Esa ruta hace una consulta a la base, así que además de avisar, mantiene el proyecto activo.
- **El backup nocturno** también consulta la base todas las noches.
- **Staging** no tiene ninguna de las dos cosas y se puede pausar sin que importe: se reanuda cuando haga falta.
- **Si pasa en producción durante la beta,** es señal de pasar a **Supabase Pro** (USD 25 por mes), que nunca pausa. Está en los disparadores del plan.

## Reanudar (dentro de los 90 días)

1. Supabase → el proyecto → **Resume project** (o *Restore*). Tarda unos minutos y vuelve con los datos y la configuración.
2. Verificar:
   - [ ] `/api/health` responde `{"status":"ok"}`.
   - [ ] Se puede entrar con código por email y con Google.
   - [ ] Las tareas programadas siguen activas. En el SQL Editor:

     ```sql
     select jobname, schedule, active from cron.job;
     select status, start_time from cron.job_run_details order by start_time desc limit 5;
     ```

   - [ ] El chat entrega mensajes en vivo.
   - [ ] Los saldos suman 0: `select sum(balance_minutes) from public.credit_accounts;`.
3. Correr el backup a mano (Actions → Backup de la base → `prod`).
4. **Revisar qué quedó a medias mientras estuvo pausado.** Al volver, `pg_cron` procesa lo pendiente: vencen pedidos y se completan clases. Mirá `/admin/disputas` y los comentarios.

## Después de los 90 días

Ya no se puede reanudar desde el dashboard. Hay que **crear un proyecto nuevo y restaurar un backup**:

1. **Crear el proyecto:** Supabase → New project, en `sa-east-1` (São Paulo).
2. **Restaurar el último backup de R2** siguiendo [Backups: cómo restaurar](../backups.md#cómo-restaurar). Si Supabase ofrece descargar el backup del proyecto pausado y es más reciente, usá ese.
3. **Reconfigurar Auth** en el proyecto nuevo (Authentication), porque la configuración no viaja en el backup:
   - **URL Configuration:** Site URL `https://campustime.com.ar` y las URLs de redirección.
   - **Providers → Google:** el client ID y el secreto. En Google Cloud, agregá la URL de callback del proyecto nuevo.
   - **Emails:**
     - SMTP de Brevo;
     - remitente;
     - plantillas, con el código de 6 dígitos (como `supabase/templates/codigo-de-ingreso.html`);
     - vencimiento del código.
   - **Attack Protection:** Turnstile.
   - **Multi-Factor:** TOTP habilitado.
4. **Actualizar las claves en Vercel:**
   - `SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_URL`;
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_SECRET_KEY`;
   - después, **Redeploy**.

   Usá las claves nuevas (`sb_publishable_…` y `sb_secret_…`), no las legacy. Cuando todo ande, desactivá las legacy del proyecto nuevo ([Rotar claves](rotar-claves.md#claves-legacy-anon-y-service_role)).
5. **Actualizar GitHub:**
   - `SUPABASE_PROJECT_REF_PROD`;
   - `SUPABASE_DB_PASSWORD_PROD`.
6. **Actualizar la CLI** en la máquina: `npx supabase link --project-ref <ref nuevo>`, y la nota de despliegue con la referencia nueva.
7. **Verificar** con la lista de [Reanudar](#reanudar-dentro-de-los-90-días).
8. **Avisar a las personas** que tienen que volver a ingresar, porque las sesiones no sobreviven. Si se perdieron datos entre el último backup y la pausa, contalo; si hubo datos personales perdidos, seguí además el [runbook de incidentes](incidente-datos-personales.md).
