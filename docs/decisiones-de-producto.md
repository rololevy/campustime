# Decisiones de producto

Reglas acordadas que guían la implementación. Si alguna cambia, se actualiza acá en el mismo PR que la implementa.

## 1. Las sesiones son solo virtuales (2026-11-25)

Todas las sesiones son por videollamada (Meet, Zoom, Jitsi o la que elijan las personas). La plataforma no ofrece ni coordina encuentros presenciales.

**Por qué:**

- **Seguridad.** No exponemos a dos personas que no se conocen a encontrarse en un mismo lugar.
- **Menos complejidad en el MVP.** No hay lugares, sedes de encuentro ni guías de seguridad presencial que mantener.
- **Más alcance.** Se puede aprender con gente de cualquier sede o universidad.

**Implica:**

- Las sesiones no tienen campo de modalidad ni de lugar.
- Quien enseña pega el link de la videollamada al aceptar. El link solo lo ven las dos personas de esa sesión.
- La sede y la institución sirven para afinidad en el match (misma carrera o materia), no para coordinar dónde encontrarse.
- Si dos personas deciden verse en persona, lo acuerdan por su cuenta: la plataforma no lo gestiona.

## 2. El crédito se transfiere cuando se confirma la sesión, no cuando se genera el link (2026-11-25)

Generar un link no prueba que la sesión haya ocurrido. Además, la asistencia a Meet no se puede verificar desde la plataforma: la API de Google requiere Workspace.

| Momento | Qué pasa con el crédito |
|---|---|
| Quien aprende pide la sesión | Se **reserva**: deja de estar disponible, pero no se transfiere. |
| Quien enseña rechaza, la solicitud vence (48 h) o alguien cancela antes del inicio | La reserva vuelve a quien la pidió. |
| Termina el horario y **quien aprende confirma** | Se transfiere a quien enseñó. |
| **Quien enseña confirma** y quien aprende no objeta en 72 h | Se transfiere automáticamente. |
| **Nadie confirma** en 7 días | La reserva vuelve a quien la pidió. |
| Alguien dice que la sesión no ocurrió | Queda en disputa y la resuelve moderación. |

Las reseñas, los reportes y el tope de sesiones acreditadas por par de personas por semana limitan el abuso, por ejemplo marcar como hechas sesiones que nunca ocurrieron.

## 3. Parámetros del sistema de créditos (2026-11-29)

Viven en la tabla `private.settings` y se pueden ajustar con una migración, sin tocar el código.

| Parámetro | Valor inicial | Para qué sirve |
|---|---|---|
| `welcome_bonus_minutes` | 120 (2 créditos) | Bono al acreditarse, una sola vez por persona. |
| `request_expiry_hours` | 48 | Un pedido sin respuesta vence y devuelve la reserva. |
| `auto_complete_hours` | 72 | Si quien enseña confirmó y nadie objeta, se paga. |
| `abandon_days` | 7 | Si nadie confirma, la reserva vuelve a quien aprende. |
| `max_paid_sessions_per_pair_per_week` | 3 | A partir de la cuarta sesión semanal entre las mismas dos personas, se completa sin pago (antifraude). |
| `monthly_donation_limit_minutes` | 300 | Tope de donaciones por persona cada 30 días. |

Invariantes que verifican los tests: la suma de todos los saldos es cero (la cuenta `system` queda negativa por lo emitido), y lo reservado por cada persona es igual a la suma de sus sesiones abiertas como aprendiz. Si se borra una cuenta, su saldo pasa al fondo solidario.

## 4. Búsqueda y sugerencias (2026-11-30)

`find_teachers` muestra solo personas acreditadas (las suspendidas quedan afuera) y nunca devuelve emails. Sin habilidad elegida, sugiere personas para todo lo marcado en "Quiero aprender". Cada resultado muestra los motivos de la sugerencia. Los pesos están en `private.settings`:

| Parámetro | Valor inicial | Motivo que se muestra |
|---|---|---|
| `match_weight_skill` | 4 por habilidad | Enseña algo que buscás (requisito) |
| `match_weight_same_campus` | 3 | "Misma sede que vos" |
| `match_weight_same_institution` | 2 | "Misma universidad que vos" (si no es la misma sede) |
| `match_weight_reciprocal` | 3 | "Quiere aprender X, que vos enseñás" |
| `match_weight_availability` | 2 | "Tiene horarios cargados" (sin horarios no se le puede pedir clase) |
| `match_max_experience_points` | 3 | "Dio N clases" (1 punto por clase, con tope) |

Las clases son virtuales, así que la sede suma puntos pero no filtra resultados. Falta excluir a las personas bloqueadas, que llega con la Fase 3. Las reseñas se sumarán al puntaje cuando existan.

## 5. Reportes y bloqueos (2026-12-03)

- **Bloquear** aplica en las dos direcciones:
  - no se ven en la búsqueda;
  - para quien fue bloqueada, el perfil de quien bloqueó no existe;
  - no pueden pedirse clases, escribirse ni regalarse créditos (lo aseguran triggers en la base);
  - las clases futuras pendientes entre ellas se cancelan y se devuelven las reservas.

  No se le avisa a la otra persona: si intenta algo, ve un mensaje neutro ("hay un bloqueo de por medio").
- **Reportar** se puede hacer desde un perfil, un mensaje o una reseña. Motivos:
  - acoso;
  - contenido inapropiado;
  - pedir que le hagan trabajos o exámenes;
  - fraude con créditos;
  - spam;
  - otro (con detalle obligatorio).

  Se guarda una copia del contenido como evidencia. Moderación recibe un mail con cada reporte. Hay un tope de 10 reportes por persona por día (`reports_max_per_day`). Quien reporta puede bloquear en el mismo paso.
- Hasta que exista el panel de moderación, los reportes se revisan en `public.reports` desde Supabase Studio.

## 6. Equipo de moderación y panel `/admin` (2026-12-04)

### Roles

| Rol | Qué puede hacer |
|---|---|
| `moderator` | Ver métricas, resolver reportes, suspender y levantar suspensiones, y resolver disputas. |
| `admin` | Todo lo anterior, y además aprobar o rechazar los dominios de "Sumá tu universidad". |

### Dar o quitar un rol

Se hace desde el SQL Editor de Supabase, que corre como `service_role`:

```sql
select public.grant_staff_role('<id de la persona>', 'admin');  -- o 'moderator'
select public.grant_staff_role('<id de la persona>', null);     -- quitar
```

### Reglas

- Las funciones `admin_*` usan la sesión de quien las llama, nunca la clave secreta, y verifican su rol. Cada acción queda en `audit_log`, que no se puede editar y se ve en `/admin/registro`.
- Si alguien sin rol entra a `/admin`, ve "No encontramos esta página": así el panel no queda expuesto.
- **Suspender** a alguien:
  - deja de estar acreditado, así que no busca, no aparece y no escribe;
  - se cancelan sus clases futuras pendientes y se devuelven las reservas;
  - le llega un mail.
- **Al resolver una disputa** se les avisa a las dos personas. Al aprobar un dominio se les avisa a quienes lo pidieron.
- **Verificación en dos pasos (MFA) obligatoria** para todo el equipo:
  - `private.require_staff` exige que la sesión tenga el segundo paso verificado (`aal2`); si no, las funciones `admin_*` devuelven `mfa_required`;
  - en la app, `/admin` manda a `/admin/seguridad`: la primera vez se escanea un QR con una app autenticadora y después se ingresa el código de 6 dígitos una vez por sesión.

### Si alguien del equipo pierde el celular

En Supabase Studio, ir a Authentication → Users → la persona → borrar su factor de MFA. Otra opción, desde el SQL Editor:

```sql
delete from auth.mfa_factors where user_id = '<id de la persona>';
```

La próxima vez que entre a `/admin` va a configurar la app de nuevo.

## 7. Consentimiento, acceso y borrado de datos (2026-12-06)

- **Consentimiento expreso** (Ley 25.326):
  - antes de usar la app, cada persona confirma que tiene 18 años o más y acepta los Términos y la Política de privacidad, incluida la transferencia internacional;
  - se guarda la versión aceptada (`profiles.terms_version`, solo con `accept_terms`);
  - si `siteConfig.legalVersion` cambia, se pide aceptar de nuevo al entrar (`requireMember` manda a `/bienvenida`).
- **Acceso:** `/cuenta` descarga un JSON con todos los datos de la persona (`export_my_data`). No incluye los reportes hechos sobre ella, para proteger a quien reportó.
- **Supresión:** desde `/cuenta`, escribiendo BORRAR.
  - Primero `prepare_account_deletion` cancela las clases abiertas y devuelve las reservas, y borra las entradas de la lista de espera.
  - Después el servidor borra el usuario de Auth; lo demás cae en cascada y el saldo va al fondo solidario.
  - Se conservan, sin identificar a la persona, los movimientos de créditos, los reportes que hizo y el registro de moderación.
  - Llega un email de confirmación.
- **Revisión legal:** los textos son una primera versión escrita para que se entiendan. Conviene que los revise el área legal de la facultad antes del lanzamiento público.

## 8. Backups (2026-11-29)

- **Cada noche:** backup de producción, con un simulacro de restauración automático en el mismo workflow. Se cifra con age, con la clave privada fuera de GitHub y de R2, y se guarda en Cloudflare R2 durante 30 días.
- **Detalle y procedimiento de restauración:** en `docs/backups.md`.
- **Política de privacidad:** pasa a la versión `2026-12-02`, que agrega los backups en R2 (Estados Unidos) y su retención de 30 días. Hay que aceptarla de nuevo. La versión anterior figuraba con fecha 2026-12-06 por error.

## 9. Monitoreo de errores (2026-12-02)

- **Sentry** (plan gratuito, región UE), con el SDK `@sentry/nextjs` en el cliente, el servidor y edge, más `onRequestError` y pantallas de error (`(app)/error.tsx` y `global-error.tsx`).
- **Privacidad:**
  - `sendDefaultPii: false`;
  - `beforeSend` (`src/lib/observability/scrub.ts`) quita emails de cualquier texto, cookies, cuerpos de requests, headers salvo el user-agent, y códigos o tokens de las URLs;
  - de la persona solo queda el id;
  - sin Session Replay;
  - en el proyecto de Sentry, activar "Prevent Storing of IP Addresses".
- **Qué se registra:** errores no manejados y, con `reportError`, los que se manejan pero alguien tiene que mirar (emails que no salieron, fallas al borrar una cuenta). Los errores esperables de las personas (por ejemplo, un horario superpuesto) no se mandan.
- **Configuración:** sin `NEXT_PUBLIC_SENTRY_DSN` queda apagado (local, tests, Docker). Los source maps se suben en el build de Vercel con `SENTRY_AUTH_TOKEN` y se borran del sitio publicado. Los eventos del navegador pasan por `/monitoreo` para que no los frenen los bloqueadores de anuncios.

**Problema conocido (diciembre de 2026): los stack traces se ven compilados.**

Los source maps se suben bien y los `debugId` coinciden. El problema es que, en el build de Vercel, el paso de subida de `@sentry/nextjs` 11.15 agrega su propia línea de identificación al principio de cada archivo, encima de la que ya pone Turbopack, y no corrige los source maps (que son *index maps* con secciones). El código queda corrido una línea y Sentry no lo encuentra.

Según el SDK, con Next 16 no debería inyectar (`usesNativeDebugIds`). En un build local no pasa, y la variable `TURBOPACK` vale `auto` en los dos entornos.

Los errores igual llegan con el archivo, la URL y la versión. Se vuelve a probar con los botones de `/admin` cuando se actualice el SDK.

## 10. App instalable (PWA) (2026-12-03)

- **Manifiesto** (`src/app/manifest.ts`): abre en `/inicio`, en modo `standalone`, con accesos directos a Buscar, Sesiones y Mensajes.
- **Íconos:** normales, *maskable* para Android e `apple-icon` para iPhone, generados con `node scripts/generate-icons.mjs` a partir del logo.
- **Sin service worker:** hoy no hace falta para instalarla, y así evitamos servir páginas viejas en caché. Se va a sumar con las notificaciones push (Fase 6).
- **"Cuenta" → "CampusTime en tu celular":** botón de instalar en Chrome, Edge y Android, y los pasos para hacerlo en Safari de iPhone.

## 11. Auditoría previa a la beta (2026-12-03)

### Advisors de Supabase (seguridad y rendimiento)

Los corrimos sobre producción y staging (`supabase db advisors`).

- **38 avisos de "función SECURITY DEFINER que puede ejecutar `authenticated`"**: son intencionales. Así está diseñada la app: los cambios de créditos, sesiones, chat y moderación pasan solo por funciones que validan antes de escribir. Revisamos una por una que las 38 identifican a la persona: 27 con `auth.uid()` y 11 del equipo con `private.require_staff` (rol + verificación en dos pasos).
- **4 tablas con RLS y sin políticas** (`audit_log`, `reports`, `staff_roles`, `waitlist_entries`): también intencional. Sin políticas nadie las lee ni las escribe directo; solo a través de las funciones.
- **2 claves foráneas sin índice** (`audit_log.actor_id`, `reviews.reviewer_id`): corregido en `20261207120000_advisor_indexes.sql`.
- **Protección contra contraseñas filtradas**: no aplica, porque no hay contraseñas (y es una función del plan Pro).
- **Índices sin uso**: es normal con pocos datos. Se revisan después de la beta.

### Accesibilidad (axe, WCAG 2.1 A y AA)

`e2e/accesibilidad.spec.ts` corre axe en cada PR sobre:

- las páginas públicas;
- las de la app con datos (una clase pedida, el chat y el historial);
- los diálogos abiertos (reportar, bloquear, borrar la cuenta);
- el panel del equipo, después de la verificación en dos pasos.

Revisa cada pantalla en modo claro y oscuro. Falla ante problemas serios o críticos.

Qué corregimos:

- **Verde de "éxito"** más oscuro (`#166534`): el cartel de la portada daba 4,38:1 y hace falta 4,5:1.
- **Textos de ejemplo de los campos** (placeholders): pasan al gris `muted` completo, porque daban 3,4:1.
- **Botones rojos en modo oscuro**: ahora llevan texto oscuro (`--danger-foreground`). Con texto blanco sobre el rojo claro daban 2,77:1.
- **Estrellas de las calificaciones**: un ámbar más oscuro en modo claro (`--star`, 3,2:1; antes 2,15:1). Para gráficos alcanza con 3:1.
- **Link "Ver perfil"**: su nombre accesible ahora contiene el texto visible (WCAG 2.5.3). Así funciona con control por voz.

### Lighthouse (perfil de celular)

Lighthouse 13.6.

| Página | Rendimiento | Accesibilidad | Buenas prácticas | SEO |
|---|---|---|---|---|
| `/` (producción, 3 corridas) | 92–99 | 96 → 100 con el verde corregido | 100 | 100 |
| `/ingresar`, `/privacidad` (producción) | 94 | 100 | 100 | 63* / 100 |
| `/buscar`, `/sesiones`, `/historial` (con sesión) | 97–100 | 100 | 100 | — |
| `/inicio`, `/personas/…`, `/mensajes/…`, `/cuenta` (con sesión) | 84–88 | 100 | 100 | — |

\* `noindex` a propósito: el ingreso y las páginas privadas no se indexan.

**Las páginas con sesión** se midieron con un build de producción local contra staging y personas descartables. Las de 84–88 tienen como elemento más grande algo que llega por *streaming*, cuando terminan las consultas a la base. Desde una máquina local cada consulta va hasta São Paulo, y el servidor tarda 200–450 ms en completar la respuesta. En producción la app corre en Vercel `gru1`, al lado de la base.

Con throttling real (devtools), en esas páginas:

- **LCP: 1,7–2,1 s**, dentro del rango "bueno" (menos de 2,5 s).
- **Bloqueo por JavaScript: 420–650 ms**, sobre todo la hidratación de React con la CPU 4 veces más lenta. Esto es lo que queda por mejorar.

Durante la beta hay que medir en producción con cuentas reales. Si no alcanza, estos son los primeros candidatos:

- ~~Sacar del `Suspense` los textos fijos.~~ Hecho (2026-12-07): en `/cuenta` y en el chat, títulos, explicaciones y botones fijos salen en el HTML inicial; solo esperan a la base los datos de la persona, el nombre de la otra persona y los mensajes (una sola consulta por pedido, con `cache` de React).
- ~~Que el cliente de Supabase (unos 70 KB) se baje solo en el chat.~~ Hecho (2026-12-07): el chat lo importa recién al montarse, así no viaja con la precarga de los links al chat.

## 12. Beta abierta, invitaciones y métricas (2026-12-08)

**Beta abierta.** Puede entrar cualquier persona con email de una universidad argentina, sin carrera ni sede piloto. Las universidades sin dominio registrado se suman con "Sumá tu universidad".

**Portada.** `siteConfig.betaOpen` (en `src/config/site.ts`) cambia la portada:

- `false`: invita a la lista de espera.
- `true`: invita a entrar.

La app funciona igual en los dos casos.

**Invitaciones** (`/admin/lista-de-espera`, solo admin):

- Se invita por orden de inscripción, a todas o a las de una universidad. Al abrir se invita a toda la lista de una vez (ver [sección 15](#15-plataforma-nacional-sin-universidad-de-arranque-2026-12-11)); el tope diario solo reparte el envío si la lista lo supera.
- A quien ya tiene cuenta (por el email con el que entra o por un email institucional verificado) no se le escribe.
- **Tope:** 100 invitaciones cada 24 horas (`waitlist_invites_per_day`), porque el cupo diario de Brevo (300) es compartido con los códigos de ingreso y los avisos.
- Si un email no sale, la persona vuelve a quedar pendiente y el error queda en Sentry.
- Cada tanda queda en el registro.
- El email es uno solo y muestra lo que la persona contó que quería enseñar o aprender.

**Métricas** (`/admin/metricas`, todo el equipo; solo números agregados):

| Objetivo | Cómo se mide | Meta |
|---|---|---|
| Activación | Personas acreditadas con al menos una habilidad publicada | ≥ 60 % |
| Una clase en los primeros 30 días | De quienes se acreditaron hace 30 días o más, cuántas completaron una clase (dada o recibida) en sus primeros 30 días | ≥ 30 % |
| Pedidos que terminan en clase | Completados sobre pedidos cerrados (completados, rechazados, cancelados, vencidos o devueltos en una disputa) | ≥ 50 % |
| Primera respuesta | Mediana entre el pedido y la respuesta de quien enseña. Cuentan los pedidos vencidos y los que llevan más de 24 h sin respuesta; los que se cancelaron antes de recibir respuesta, no | < 24 h |

Criterios de cálculo:

- Solo cuentan las personas acreditadas y no suspendidas.
- La fecha de acreditación es la del bono de bienvenida.
- Con menos de 5 casos se muestra el número, pero no se evalúa.
- Además hay una tabla semana a semana (8 semanas, hora de Argentina) y otra por universidad.

## 13. Comentarios sobre la plataforma (2026-12-09)

**Dónde se mandan.** En `/comentarios`. Llegan por tres caminos:

- el link "Comentarios sobre la beta" del pie de cada pantalla;
- el aviso "Estamos en beta" al final del inicio;
- la dirección directa.

**Qué se guarda:**

- **El tipo:** algo no funciona, una idea u otra cosa.
- **El texto:** de 5 a 2000 caracteres.
- **La pantalla desde la que se mandó:** solo la ruta, sin parámetros, porque pueden traer códigos o datos.

Hay un límite de 10 comentarios por día por persona. No hace falta estar acreditada, solo tener cuenta.

**Qué ve la persona.** Lo que mandó, con su estado (nuevo, visto, resuelto) y la respuesta "del equipo", sin el nombre de quien respondió.

**Qué hace el equipo** (`/admin/comentarios`, moderación y admin):

- Tiene tres pestañas: Nuevos, Vistos y Resueltos.
- Ve el nombre de la persona y la pantalla, pero no su email.
- **Al responder,** a la persona le llega un mail ("Te respondimos en CampusTime") y ve la respuesta en la app.
- Cada respuesta queda en el registro.
- Los comentarios nuevos aparecen en "Pendientes" del resumen.

**Borrar la cuenta.** El comentario queda sin identificación, como los reportes, y ya no se puede responder. Los comentarios también entran en la descarga de datos.

**Política de privacidad, versión `2026-12-03`.** Suma:

- los comentarios como dato guardado;
- quién los lee;
- que se conservan sin identificación.

Al entrar, se pide aceptarla de nuevo.

## 14. Ajuste de créditos (2026-12-10)

**Para qué.** Para corregir errores sin tocar la base a mano: una clase que no se registró, un bono duplicado, una disputa mal resuelta.

**Dónde.** En `/admin/creditos`, solo admin y con el segundo paso. Se busca a la persona:

- por nombre (sin importar tildes);
- o por su email exacto, de ingreso o institucional. Sirve cuando alguien escribe a contacto, y el panel nunca muestra emails.

**Cómo es el ajuste:**

- Se suma o se quita de a media hora (0,5 créditos), hasta 20 créditos por ajuste.
- El motivo es obligatorio (de 5 a 200 caracteres) y **lo ve la persona**.
- Pide confirmación.
- Nadie ajusta su propia cuenta.

**Cómo queda asentado:**

- Es un movimiento `adjustment` del libro mayor contra la cuenta del sistema, así la suma de saldos sigue en cero.
- No se puede quitar más que lo disponible (saldo menos lo reservado para clases pedidas).
- La persona recibe un mail con el monto, el motivo y su saldo nuevo, y lo ve en su historial como "Ajuste del equipo", con el motivo.
- El registro del equipo guarda el monto y el motivo.

## 15. Plataforma nacional, sin universidad de arranque (2026-12-11)

**Decisiones:**

- **Ninguna universidad es la de arranque.** El plan original empezaba por la UTN y eso quedó descartado. Los textos, los ejemplos y el catálogo no se atan a ninguna universidad.
- **La beta se abre de una, sin olas.** Al prender `betaOpen` se invita a toda la lista de espera. Se abrió el 2026-12-05. El tope diario de invitaciones ([sección 12](#12-beta-abierta-invitaciones-y-métricas-2026-12-08)) queda solo para cuidar el cupo de emails.
- **La apertura no depende de presentar el proyecto ante una universidad.**

**Catálogo por área de estudio** (migración `20261211120000_national_catalog.sql`):

- **Áreas:** exactas, naturales e ingeniería; salud; sociales y humanidades; derecho; económicas y administración; arquitectura y diseño. Siguen las categorías de programación, idiomas, herramientas, habilidades académicas, y arte y deporte.
- **Qué pasó con "Materias básicas":** tenía el primer año de ingeniería de la UTN y pasó a ser el área de exactas e ingeniería. Inglés I y II se movieron a Idiomas, Economía a Económicas y Legislación a Derecho. Ninguna materia cambió de id, así que las habilidades que ya cargó la gente quedan igual.
- **Materias nuevas:** se sumaron materias comunes de otras carreras, y los nombres que usan otras universidades se agregaron como alias. Por ejemplo, "Cálculo I" encuentra Análisis Matemático I.
- **Es un punto de partida:** las materias que propone la gente se usan enseguida, sin esperar revisión.

**Riesgo de abrir de una.** El cupo de Brevo (300 emails por día) es compartido entre:

- los códigos de ingreso;
- los códigos para verificar el email institucional;
- los avisos.

Si un día se agota, los códigos por email no llegan hasta el día siguiente; entrar con Google sigue funcionando. Si pasa varios días seguidos, toca pasar a un plan pago.

**Política de privacidad, versión `2026-12-05`.** Los datos de la lista de espera se guardan hasta doce meses después de que abra la beta. Antes decía "después del lanzamiento en tu universidad", que suponía abrir universidad por universidad. Al entrar, se pide aceptarla de nuevo.

## 16. Todas las universidades registradas (2026-12-12)

**Qué hay.** Las universidades e institutos universitarios del listado oficial de la Subsecretaría de Políticas Universitarias (diciembre de 2024), con sus dominios de email (migración `20261212120000_all_universities.sql`). Son 142 en total: las 29 que ya estaban y 113 nuevas. Quien verifica un email de cualquiera de ellas queda acreditada en el momento, sin esperar que el equipo apruebe el dominio.

**Cómo se eligió cada dominio.** Es el del sitio oficial de la institución, y se verificó que:

- **reciba email:** tiene registro MX;
- **sea de esa institución:** el título del sitio la nombra o, si el sitio no lo muestra, una fuente oficial lo cita.

Algunas tienen un segundo dominio verificado, porque su sitio redirige a él o porque lo usan para el email (por ejemplo, Siglo 21 con `ues21.edu.ar`). Todos incluyen subdominios, así que `alumnos.<dominio>` también funciona.

**Qué quedó afuera:**

- **Sin dominio propio confirmado:** el Instituto Universitario CIAS y el Instituto Universitario de Ciencias Empresariales.
- **Sin email institucional:** el Instituto Universitario Provincial de Seguridad de Jujuy.
- **Fuera del alcance:** la FLACSO, la sede Buenos Aires de la Universidad de Bologna, y los centros de investigación y formación profesional del listado.

Esas personas pueden usar "Sumá tu universidad" o, cuando exista, la verificación por constancia.

**Si un dominio está mal o falta uno.** Se corrige desde el panel (`/admin/dominios`) cuando alguien lo pide, o con una migración nueva. Un dominio que no coincide con ningún email no rompe nada.

**Quien ya esperaba.** La migración acredita a quien tenía una afiliación pendiente con uno de estos dominios, igual que cuando el equipo aprueba un dominio, y deja aprobado su pedido de "Sumá tu universidad". A diferencia del panel, que le manda un email a quien pidió el dominio (`notifyDomainApproved`), la migración no avisa: la persona lo ve al entrar. Al aplicarla no había nadie esperando, ni en staging ni en prod.

## 17. Acreditación con constancia (2026-12-13)

**Para quién.** Para quien no puede verificar un email institucional: su universidad no se lo da, no lo usa, o el dominio todavía no está registrado. Sube una constancia y el equipo la revisa a mano. Es la verificación manual que el plan dejaba para más adelante; con la beta abierta a todo el país hacía falta ya.

**Cómo es el pedido** (en `/inicio`, mientras no haya una acreditación activa):

- Elige la universidad de la lista (y la sede, si la universidad tiene) y sube un PDF, JPG o PNG de hasta 4 MB.
- Las fotos grandes se achican en el navegador antes de subirse (lado mayor de 2200 px). Vercel corta los pedidos de más de 4,5 MB.
- El servidor mira los primeros bytes del archivo: el nombre o el tipo que dice el navegador no alcanzan.
- Una sola constancia en revisión por persona, y hasta 5 pedidos cada 30 días.
- La misma constancia no acredita dos cuentas: se guarda su SHA-256 (no permite reconstruir el archivo) y se rechaza si ya está en un pedido pendiente o aprobado de otra persona.
- Se puede cancelar mientras está en revisión.

**Dónde vive el archivo.** En un bucket privado de Supabase Storage (`constancias`), sin políticas: solo el servidor lo usa, con la clave secreta. Ni quien lo subió lo puede volver a abrir. Todo pasa por `src/lib/storage`, por si algún día cambia el proveedor.

**Quién la revisa.** Solo admin, con el segundo paso, en `/admin/constancias`:

- La ve con un link que dura 10 minutos.
- Revisa que el nombre coincida con el del perfil, que sea de esa universidad y que sea reciente.
- **Aprobar** crea una afiliación activa sin email (`method = 'document'`), con la sede si la eligió; sale el bono de bienvenida por el trigger de siempre.
- **Rechazar** pide un motivo (de 5 a 300 caracteres), que le llega a la persona.
- Nadie revisa su propio pedido. Cada decisión queda en el registro, sin datos de la constancia.

**Cuándo se borra el archivo.** Apenas se decide, se cancela o se borra la cuenta. Lo que nadie revisó en 30 días vence (tarea diaria `expire-document-requests`) y su archivo se borra también. El borrado lo hace el servidor, que es el único que puede: corre después de cada decisión o cancelación y cada vez que un admin abre el panel. Si falla, queda para la próxima y el error va a Sentry.

**Política de privacidad y términos, versión `2026-12-06`.**

- **Privacidad:** suma el archivo (solo hasta que se revisa), la huella, quién lo ve y cuánto se guarda.
- **Términos:** la constancia tiene que ser propia, verdadera y reciente; usar una ajena o adulterada es motivo de suspensión.
- **Re-aceptación:** se pide aceptarlas de nuevo al entrar.
- **Versión del día siguiente:** la `2026-12-05` ya estaba usada y la versión es una fecha, así que esta queda como `2026-12-06`.

**Pendiente.** No hay revalidación anual: una acreditación con constancia no vence. Queda para cuando haga falta (estaba en la fase 6 del plan, junto con la del email).

## 18. Recordatorio de las clases del día siguiente (2026-12-14)

**Qué.** Todos los días a las 9 de la mañana (hora de Argentina), cada persona con una clase aceptada para el día siguiente recibe un mail. Es uno solo por persona, aunque tenga varias clases: para cada una dice qué, con quién, a qué hora y el link de la videollamada, y recuerda que, si no va a poder, avise por el chat y la cancele desde Sesiones.

**Por qué.** Estaba en el plan (las tareas de la Fase 2) y había quedado afuera. Sin recordatorio, una clase acordada con días de anticipación se olvida, y eso baja "pedidos que terminan en clase" (meta ≥ 50 %).

**Cómo:**

- **El disparador:** un cron de Vercel (`vercel.json`; el plan Hobby permite uno por día y puede correr en cualquier momento de esa hora) llama a `/api/jobs/recordatorios`.
- **El secreto:** Vercel manda `Authorization: Bearer <CRON_SECRET>`. Sin `CRON_SECRET` configurado, la ruta responde 503 y no manda nada; con otro valor, 401.
- **Sin duplicados:** la base marca cada clase al tomarla (`sessions.reminder_sent_at`, función `claim_session_reminders`, solo para el servidor). Si el cron corre dos veces, la segunda no encuentra nada.
- **Qué entra:** solo clases aceptadas que empiezan al día siguiente, de 00:00 a 00:00 de Argentina. Se saltean las de personas suspendidas. Las que se aceptan después de las 9 para el día siguiente no tienen recordatorio: se acordaron hace un rato.
- **Si un mail falla:** va a Sentry y no se reintenta. Al día siguiente la clase ya pasó.

**Cupo de emails.** Hasta dos mails por clase (menos si alguien tiene varias), dentro del cupo diario de Brevo compartido con los códigos de ingreso.

**Privacidad.** No hace falta cambiar la política: ya dice que mandamos emails sobre la actividad de cada persona.

## 19. Certificado de horas enseñadas (2026-12-15)

**Qué.** Quien enseñó al menos una clase completada descarga desde `/historial` un PDF que certifica sus horas. El certificado incluye:

- su nombre y su universidad (y sede);
- cuántas horas, clases y personas;
- el período, de la primera clase a la última;
- una tabla por materia.

No incluye los nombres de quienes aprendieron.

**Por qué.** Es el incentivo para quien enseña, el lado más difícil de conseguir. El plan lo dejaba para después de la beta, pero sin docentes no hay intercambio.

**Qué cuenta.** Solo las clases `completed` en las que la persona enseñó, es decir, las que las dos personas confirmaron o que nadie objetó en 72 horas. No cuentan las devueltas en una disputa, las canceladas ni las que dio como alumna.

**Cómo se verifica.** Un PDF se puede falsificar, así que cada certificado tiene un código al azar:

- **El código:** 20 caracteres de un alfabeto sin confundibles (sin 0, 1, I ni O), es decir, 100 bits: imposible de adivinar.
- **Lo que se guarda:** la base guarda la "foto" de lo que dice el certificado (`teaching_certificates`). La página pública `/certificados/<código>` muestra esa foto. En `/certificados` se puede escribir el código, sin importar guiones ni mayúsculas.
- **Reutilización:** si nada cambió desde el último certificado, se reutiliza el mismo código. Si cambió (una clase nueva, otro nombre o universidad), se emite otro, y los anteriores siguen verificando lo que decían en su fecha.
- **Al borrar la cuenta:** los certificados se borran y dejan de verificarse.
- **Límite:** 10 certificados nuevos por día por persona.

**Qué aclara el certificado.** Que las horas son de clases virtuales confirmadas, y que CampusTime es un banco de tiempo entre personas: no es una institución educativa, y el certificado no es un título ni lo emite una universidad.

**El PDF.** Se arma en el servidor con `pdf-lib`, que es JavaScript puro y anda igual en Vercel y en la imagen de Docker. Usa las fuentes estándar del PDF (Helvetica), que traen los caracteres del castellano; los que no pueden mostrar, como emojis o ideogramas, se sacan del texto. Ocupa una página A4, y si hay más de 12 materias, las últimas se agrupan como "Otras N materias".

**Política de privacidad, versión `2026-12-07`.** Suma:

- el certificado como dato guardado;
- para qué se usa;
- que quien tenga el código ve lo que dice;
- que se borra con la cuenta.

La versión es una fecha y la `2026-12-06` ya estaba usada, así que esta queda como `2026-12-07`. Al entrar, se pide aceptarla de nuevo.

## 20. Notificaciones push (2026-12-16)

**Qué avisan.** A la otra persona:

- **Mensaje nuevo:** quién escribió y el comienzo del texto. Lleva al chat, y los de la misma conversación se reemplazan en vez de apilarse.
- **Cambios en una clase:** pedido, aceptada, rechazada, cancelada, confirmada por quien enseñó, reseña o disputa. Lleva a Sesiones. Va además del mail de siempre.

**Cuándo no avisan.**

- **Si la persona está en el chat:** si leyó la conversación en los últimos 2 minutos, no se le manda el aviso del mensaje.
- **Personas suspendidas:** no reciben avisos.

**Cómo se activan.**

- **Por dispositivo:** se activan en `/cuenta` → Notificaciones. El navegador pide permiso.
- **iPhone y iPad:** solo andan con la app instalada en la pantalla de inicio (iOS 16.4 o más nuevo), y la cuenta lo explica.
- **Botón de prueba:** "Mandarme una de prueba".
- **Mantenimiento:** `PushSync`, en el layout de la app, mantiene la suscripción al día cuando el navegador la cambia o se rotan las claves. Solo actúa si el permiso ya estaba dado y la persona no las desactivó en ese dispositivo.
- **Al salir de la cuenta:** el dispositivo deja de recibir avisos. En una compu compartida, la próxima persona no tiene que ver los mensajes de la anterior.

**Cómo funciona.**

- **El service worker** (`public/sw.js`) solo maneja los avisos y no guarda páginas en caché. Solo lleva a rutas propias: un link a otro sitio termina en `/inicio`.
- **El envío:** lo hace el servidor con `web-push` 3.6.7 y claves VAPID (`VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`, en runtime). Sin las claves, todo queda apagado y la cuenta dice que no está disponible.
- **Los datos:** cada dispositivo es una fila de `push_subscriptions`, con como mucho 10 por persona.
  - Solo se aceptan direcciones de los servicios de push de Google, Mozilla, Apple y Microsoft, así nadie puede hacer que el servidor mande pedidos a una dirección cualquiera.
  - Las que el servicio da por borradas (404 o 410), o que fallan 5 veces seguidas, se borran.
- **Cifrado:** el aviso va cifrado de punta a punta, así que el servicio de push del navegador no puede leerlo.

**Política de privacidad, versión `2026-12-08`.** Suma:

- la suscripción como dato guardado;
- el uso, con la aclaración de que el aviso de un mensaje se ve en la pantalla del dispositivo;
- el servicio de push del navegador como proveedor;
- cuánto se guarda.

Se pide aceptarla de nuevo. Las versiones van adelante del calendario porque cada una es una fecha y hubo varios cambios en pocos días; conviene que la revisión legal las consolide en una.

## 21. Uso del plan gratuito en el panel (2026-12-17)

**Qué.** El resumen de `/admin` muestra, para todo el equipo:

- **El tamaño de la base:** límite de 500 MB; el aviso salta a los 400 MB, que es el disparador del plan para pasar a Supabase Pro.
- **El tamaño de los archivos:** las constancias en revisión, con un límite de 1 GB.
- **Las personas que entraron en los últimos 30 días:** el límite es de 50.000 por mes.
- **Los ingresos de las últimas 24 horas:** cada ingreso con código usa uno de los 300 emails diarios de Brevo.
- **Las 5 tablas más grandes,** para saber qué crece.

Las barras cambian de color cerca del límite y lo dicen en texto.

**Qué no mide.** La transferencia (5 GB por mes), las conexiones en tiempo real (200 a la vez) y los emails de Brevo. Para eso hay un link al uso del proyecto en Supabase y hay que mirar las estadísticas de Brevo.

**Cómo.** La función `admin_usage()` es para el equipo con el segundo paso. Lo de Storage y `auth.users` solo existe en Supabase: en los tests con PGlite vuelve vacío.
