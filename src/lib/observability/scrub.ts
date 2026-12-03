/**
 * Limpieza de datos personales antes de mandar un evento a Sentry.
 *
 * Además de `sendDefaultPii: false` (sin IP, cookies ni cuerpos de requests),
 * se borran emails de cualquier texto, los parámetros sensibles de las URLs
 * (códigos de login, tokens) y de la persona solo queda su id.
 */

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const SENSITIVE_PARAM = /([?&#](?:code|token|token_hash|access_token|refresh_token|email|type)=)[^&#\s]*/gi;
const KEPT_HEADERS = new Set(["user-agent", "referer", "accept-language"]);

export function scrubText(text: string): string {
  return text.replace(EMAIL, "[email]");
}

export function scrubUrl(url: string): string {
  return scrubText(url.replace(SENSITIVE_PARAM, "$1[filtrado]"));
}

type Scrubbable = {
  message?: string;
  user?: { id?: string | number; [key: string]: unknown };
  request?: {
    url?: string;
    query_string?: unknown;
    cookies?: unknown;
    data?: unknown;
    headers?: Record<string, string>;
  };
  exception?: { values?: { value?: string }[] };
  breadcrumbs?: Breadcrumbish[];
};

type Breadcrumbish = { message?: string; data?: Record<string, unknown> };

export function scrubBreadcrumb<T extends Breadcrumbish>(breadcrumb: T): T {
  if (breadcrumb.message) breadcrumb.message = scrubText(breadcrumb.message);
  if (breadcrumb.data) {
    for (const key of ["url", "from", "to"]) {
      const value = breadcrumb.data[key];
      if (typeof value === "string") breadcrumb.data[key] = scrubUrl(value);
    }
  }
  return breadcrumb;
}

export function scrubEvent<T extends Scrubbable>(event: T): T {
  if (event.user) event.user = event.user.id !== undefined ? { id: event.user.id } : undefined;
  if (event.message) event.message = scrubText(event.message);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    if (event.request.url) event.request.url = scrubUrl(event.request.url);
    if (event.request.query_string !== undefined) event.request.query_string = "[filtrado]";
    if (event.request.headers) {
      event.request.headers = Object.fromEntries(
        Object.entries(event.request.headers).filter(([name]) => KEPT_HEADERS.has(name.toLowerCase())),
      );
    }
  }
  for (const breadcrumb of event.breadcrumbs ?? []) scrubBreadcrumb(breadcrumb);
  return event;
}
