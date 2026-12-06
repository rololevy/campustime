# Pruebas de navegador (Playwright)

Recorren la app como una persona, en un Chromium real, contra el **build de producción** y un **Supabase local**. Corren en el CI en cada PR (job "Pruebas de navegador").

| Archivo | Qué prueba |
|---|---|
| `ingreso.spec.ts` | Redirección al ingreso; ingreso con el código que llega por email (leído de Mailpit) y aceptación de los términos. |
| `clases.spec.ts` | Buscar, pedir, aceptar (Jitsi), confirmar, pagar y calificar. También rechazar y cancelar, con devolución de la reserva. |
| `chat-y-moderacion.spec.ts` | Mensajes en tiempo real (Realtime). Reportar un mensaje, bloquear y sus efectos en las dos personas. |
| `cuenta-y-panel.spec.ts` | Descargar los datos y borrar la cuenta. Panel con verificación en dos pasos (TOTP) y resolución de un reporte con suspensión. |
| `pwa.spec.ts` | Manifiesto, íconos y criterios de instalación de Chrome. |
| `creditos.spec.ts` | Ajuste de créditos desde el panel: buscar por email sin mostrarlo, sumar con motivo, no poder quitar de más y verlo en el historial de la persona. |
| `comentarios.spec.ts` | Mandar un comentario desde el pie de página (recuerda la pantalla), responderlo desde el panel y ver la respuesta. |
| `constancias.spec.ts` | Acreditarse con una constancia: el servidor frena un archivo que no es lo que dice, el panel la aprueba con el segundo paso, la persona queda acreditada con el bono y el archivo se borra. También cancelar el pedido. |
| `certificado.spec.ts` | Quien enseñó descarga el certificado (PDF) desde el historial; cualquiera, sin cuenta, lo verifica con el código; un código inexistente no se encuentra; quien no enseñó no puede descargarlo. |
| `notificaciones.spec.ts` | La cuenta ofrece activar las notificaciones; el service worker se sirve sin caché, muestra el aviso que llega por push (entregado con las herramientas de Chromium) y nunca lleva a otro sitio. Salir de la cuenta sigue andando. |
| `recordatorios.spec.ts` | El cron de recordatorios: rechaza sin el secreto, recuerda la clase aceptada de mañana y no la repite si corre de nuevo. |
| `lista-de-espera.spec.ts` | Una tanda de invitaciones desde el panel: invita por orden de inscripción y saltea a quien ya tiene cuenta. Las métricas cargan. |
| `accesibilidad.spec.ts` | axe (WCAG 2.1 A y AA) en todas las pantallas, con datos y diálogos abiertos, en modo claro y oscuro. Falla ante problemas serios o críticos. |

Las personas de prueba se crean directo en la base (`support/people.ts`) y se borran al final de cada archivo. Para entrar sin mandar emails, la sesión se arma con un código generado por la API de administración y se carga como cookie.

## Correrlas en tu máquina

Necesitás Docker (para `supabase start`).

```bash
supabase start
supabase status -o env   # de acá salen las claves
export SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<PUBLISHABLE_KEY o ANON_KEY>
export SUPABASE_SECRET_KEY=<SECRET_KEY o SERVICE_ROLE_KEY>
export EMAIL_DELIVERY=log NEXT_PUBLIC_SITE_URL=http://localhost:3000
npx playwright install chromium
npm run build
npm run e2e
```

Con `npx playwright test --ui` las podés ver paso a paso.
