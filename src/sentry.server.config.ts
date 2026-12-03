import * as Sentry from "@sentry/nextjs";

import { SENTRY_TUNNEL_PATH, sentryOptions } from "@/lib/observability/sentry-options";

// Solo en el runtime de Node: serveTunnelIntegration no existe en edge.
Sentry.init({
  ...sentryOptions,
  // El servidor responde el túnel por el que el navegador manda sus eventos
  // (en Vercel, además, el build genera la ruta del túnel).
  integrations: (defaults) => [...defaults, Sentry.serveTunnelIntegration({ path: SENTRY_TUNNEL_PATH })],
});
