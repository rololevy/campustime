# Incidente con datos personales

Un incidente es cualquier situación en la que datos de personas fueron (o pudieron ser) **vistos, copiados, cambiados o perdidos** por quien no debía. Por ejemplo:

- una clave con acceso a la base se filtró (ver [Rotar claves](rotar-claves.md));
- una cuenta del equipo (panel, Supabase, Vercel, GitHub) fue usada por otra persona;
- un error deja ver datos de una persona a otra (por ejemplo, una función o una política RLS mal hecha);
- un proveedor (Supabase, Vercel, Brevo, Sentry, Cloudflare) avisa de una brecha que nos afecta;
- se borraron o se corrompieron datos y hay que restaurar.

Si dudás, tratalo como incidente: es más barato bajar la alarma después que haberla subido tarde.

## 1. Contener (en la primera hora)

- [ ] **Abrí una bitácora privada** (no en GitHub). Anotá la hora, cómo te enteraste y lo que ves. Seguí anotando cada paso con su hora.
- [ ] **Cortá el acceso**, según el caso:
  - **Clave filtrada:** rotala ya ([Rotar claves](rotar-claves.md)).
  - **Cuenta del panel comprometida:** quitale el rol y cerrale las sesiones. En el SQL Editor de producción:

    ```sql
    select public.grant_staff_role('<id>', null);           -- quita el rol (queda en el registro)
    delete from auth.sessions where user_id = '<id>';       -- cierra sus sesiones
    delete from auth.mfa_factors where user_id = '<id>';    -- obliga a configurar la app de nuevo
    ```

  - **Cuenta de un proveedor comprometida:** cambiá la contraseña, cerrá todas sus sesiones, revisá que la verificación en dos pasos sea tuya y rotá todas las claves que esa cuenta puede ver.
  - **Un error del código expone datos:** en Vercel → Deployments, **promové a producción el deploy anterior** (Instant Rollback). Si el problema está en una migración, la corrección es una migración nueva. Mientras tanto, se le puede sacar el permiso a la función afectada: `revoke execute on function public.<función>(…) from authenticated;`.
  - **Hace falta cerrar todas las sesiones:** `delete from auth.sessions;`. Las sesiones abiertas siguen valiendo hasta una hora, que es lo que dura cada token.
- [ ] **Guardá la evidencia antes de que se borre:**
  - **Supabase → Logs:** Auth, API y Postgres. En el plan gratuito duran un día; exportá lo relevante.
  - **Vercel → Logs** del deploy: en Hobby duran muy poco.
  - **Sentry:** los eventos del período.
  - **El registro del equipo**, en `/admin/registro` o en la tabla `audit_log`.
  - **Si los datos cambiaron o se borraron:** el último backup bueno está en R2 ([Backups](../backups.md)). No lo pises.

## 2. Entender (en las primeras 24 horas)

Respondé por escrito, en la bitácora:

1. **Qué datos.** Usá las categorías de la política de privacidad:
   - email de ingreso;
   - perfil;
   - email institucional y afiliación;
   - clases;
   - mensajes del chat;
   - reseñas;
   - créditos;
   - reportes y bloqueos;
   - comentarios;
   - certificados de horas enseñadas (lo que dicen y su código);
   - suscripciones a notificaciones push (la dirección del navegador y sus claves);
   - constancias (el archivo, mientras se revisa, puede tener DNI o legajo);
   - lista de espera.

   ¿Hubo emails? ¿Mensajes privados? Esos son los más sensibles.
2. **De quiénes y cuántas personas.** Armá la lista de ids. Para contactarlas, los emails salen de `auth.users`: no los copies a la bitácora.
3. **Desde cuándo y hasta cuándo.** Por ejemplo, desde el commit que introdujo el error o desde la filtración de la clave.
4. **Quién accedió.** ¿Hay evidencia de que alguien lo aprovechó, o solo era posible?
5. **¿Ya está contenido?** ¿Puede volver a pasar?

## 3. Avisar

### A las personas afectadas

Si hay riesgo para ellas (emails, mensajes privados o datos que permitan contactarlas o hacerse pasar por ellas), **avisá sin demora**, idealmente dentro de las 72 horas. El aviso va por mail a cada una, en lenguaje claro y sin culpar a nadie:

> **Asunto:** Un problema de seguridad en CampusTime que te afecta
>
> Hola. El [fecha] detectamos [qué pasó, en una oración]. Afectó a [qué datos tuyos]; no afectó a [lo que no se tocó: por ejemplo, contraseñas, porque no usamos].
>
> Ya [qué hicimos: cerramos el acceso, rotamos las claves, corregimos el error].
>
> Te recomendamos [qué hacer, si aplica: desconfiar de mails que digan ser de CampusTime y pidan datos; nosotros nunca te pedimos códigos por mail].
>
> Si tenés preguntas, respondé este mail o escribinos a contacto@campustime.com.ar. Perdón por el problema.

Si son muchas personas, mandalo en tandas: el cupo diario de Brevo es compartido con los códigos de ingreso.

### A la AAIP

- **Qué dice la norma.** La Ley 25.326 no obliga a notificar los incidentes (al menos cuando se escribió esto). Sin embargo, la [Resolución 47/2018 de la AAIP](https://www.argentina.gob.ar/normativa/nacional/resoluci%C3%B3n-47-2018-312662/texto) recomienda gestionarlos e informarlos, y la AAIP ya sancionó a una empresa por no hacerlo de forma proactiva.
- **Recomendación:** si hay datos de personas expuestos, notificá a la AAIP. Contá qué pasó, qué datos, cuántas personas y qué se hizo. El canal que indica la resolución es `incidente.seguridad@aaip.gob.ar`; confirmá en el sitio de la AAIP que siga vigente.
- Si para entonces hay una ley nueva con plazos obligatorios, seguí esa ley y actualizá este runbook.

### A las universidades

Si hay un convenio o aval con alguna universidad y sus estudiantes están afectados, avisale a su contacto.

### Si el origen es un proveedor

Seguí su comunicación y sus recomendaciones, y avisá a las personas igual: para ellas, el responsable sos vos.

## 4. Corregir y cerrar

- [ ] **Corregí la causa** con un test que lo hubiera detectado: de base, de navegador o de axe, según el caso.
- [ ] **Escribí el análisis** en `docs/incidentes/AAAA-MM-DD.md`, **sin datos personales**:
  - qué pasó;
  - línea de tiempo;
  - impacto (cantidades, no nombres);
  - causa;
  - qué cambiamos para que no se repita.
- [ ] **Actualizá este runbook** si algo no estaba o no funcionó.
- [ ] **Si se restauró un backup,** corré el backup a mano y verificá que los saldos sumen 0.
