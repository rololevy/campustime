import * as z from "zod";

export const FEEDBACK_KINDS = {
  problem: "Algo no funciona",
  idea: "Una idea o mejora",
  other: "Otra cosa",
} as const;
export type FeedbackKind = keyof typeof FEEDBACK_KINDS;

export const FEEDBACK_STATUSES = {
  new: "Nuevo",
  seen: "Visto",
  done: "Resuelto",
} as const;
export type FeedbackStatus = keyof typeof FEEDBACK_STATUSES;

export const FEEDBACK_MAX = 2000;

/**
 * La pantalla desde la que se manda el comentario: solo rutas de la app, sin
 * parámetros (pueden traer datos que no queremos guardar). Si no, nada.
 */
export function safeFeedbackPage(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const path = value.split(/[?#]/)[0];
  return path.length <= 200 && /^\/([A-Za-z0-9_.-][A-Za-z0-9/_.-]*)?$/.test(path) ? path : undefined;
}

export const feedbackSchema = z.object({
  kind: z.enum(Object.keys(FEEDBACK_KINDS) as [FeedbackKind, ...FeedbackKind[]], { error: "Elegí de qué se trata." }),
  body: z
    .string()
    .trim()
    .min(5, { error: "Contanos un poco más (al menos 5 caracteres)." })
    .max(FEEDBACK_MAX, { error: `Usá como máximo ${FEEDBACK_MAX} caracteres.` }),
  page: z.unknown().transform(safeFeedbackPage),
});

export const feedbackUpdateSchema = z.object({
  id: z.uuid(),
  status: z.enum(Object.keys(FEEDBACK_STATUSES) as [FeedbackStatus, ...FeedbackStatus[]], { error: "Elegí el estado." }),
  reply: z.string().trim().max(FEEDBACK_MAX, { error: `Usá como máximo ${FEEDBACK_MAX} caracteres.` }).optional().default(""),
});

const ERRORS: Record<string, string> = {
  rate_limited: "Ya nos mandaste muchos comentarios hoy. ¡Gracias! Probá de nuevo mañana.",
  too_short: "Contanos un poco más (al menos 5 caracteres).",
  too_long: `Usá como máximo ${FEEDBACK_MAX} caracteres.`,
  not_authenticated: "Tu sesión venció. Volvé a ingresar.",
};

export function feedbackErrorMessage(dbMessage: string | undefined): string {
  const code = Object.keys(ERRORS).find((key) => dbMessage?.includes(key));
  return code ? ERRORS[code] : "No pudimos mandar tu comentario. Probá de nuevo.";
}
