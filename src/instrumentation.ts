import * as Sentry from "@sentry/nextjs";

import { sentryOptions } from "@/lib/observability/sentry-options";

export function register() {
  // Mismas opciones en Node y en edge: Sentry elige la implementación según el runtime.
  Sentry.init(sentryOptions);
}

/** Errores de Server Components, Server Actions y route handlers. */
export const onRequestError = Sentry.captureRequestError;
