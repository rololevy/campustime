import * as Sentry from "@sentry/nextjs";

import { sentryOptions } from "@/lib/observability/sentry-options";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  } else {
    Sentry.init(sentryOptions);
  }
}

/** Errores de Server Components, Server Actions y route handlers. */
export const onRequestError = Sentry.captureRequestError;
