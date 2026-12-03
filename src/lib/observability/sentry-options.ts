import { scrubBreadcrumb, scrubEvent } from "./scrub";

/** Ruta propia por la que el navegador manda los eventos (los bloqueadores de anuncios no la frenan). */
export const SENTRY_TUNNEL_PATH = "/monitoreo";

/**
 * Opciones comunes de Sentry (cliente, servidor y edge). Sin
 * NEXT_PUBLIC_SENTRY_DSN queda apagado: local, tests y la imagen de Docker.
 */
export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV,
  // Nada de IP, cookies ni cuerpos de requests; lo demás se limpia en beforeSend.
  sendDefaultPii: false,
  // Una muestra chica de trazas alcanza para ver lentitudes sin gastar el cupo gratuito.
  tracesSampleRate: 0.05,
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
};
