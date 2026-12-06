import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

// Cabeceras de seguridad para todas las rutas. La CSP completa (script-src con
// nonces) llega en la Fase 3; por ahora se bloquea el embebido en iframes y se
// restringen base-uri, form-action y object-src.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: {
    // Las constancias (hasta 4 MB) llegan por una server action. Vercel corta
    // los pedidos de más de 4,5 MB, así que el límite real lo pone el archivo.
    serverActions: { bodySizeLimit: "5mb" },
  },
  // El Dockerfile activa la salida standalone; Vercel y `next start` no la necesitan.
  output: process.env.NEXT_OUTPUT_STANDALONE === "true" ? "standalone" : undefined,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // El service worker (solo push) siempre se pide de nuevo: así los cambios llegan enseguida.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
};

// Sentry: sube los source maps en el build (si hay SENTRY_AUTH_TOKEN) para ver
// los errores con el código original, y los borra del sitio publicado.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  widenClientFileUpload: true,
  sourcemaps: { deleteSourcemapsAfterUpload: true },
  // El túnel de eventos del navegador se configura en Sentry.init (instrumentation-client y sentry.server.config).
});
