import * as Sentry from "@sentry/nextjs";

/**
 * Registra un error que se manejó (la acción no falla para la persona) pero
 * que alguien tiene que mirar: por ejemplo, un email que no salió.
 * `context` solo lleva ids, nunca datos personales.
 */
export function reportError(area: string, error: unknown, context: Record<string, string> = {}): void {
  console.error(`[${area}]`, error instanceof Error ? error.message : error, context);
  Sentry.captureException(error, { tags: { area }, extra: context });
}
