import * as z from "zod";

/** Debe coincidir con `review_window_days` en la base. */
export const REVIEW_WINDOW_DAYS = 7;

export const reviewSchema = z.object({
  sessionId: z.uuid(),
  rating: z.coerce
    .number({ error: "Elegí de 1 a 5 estrellas." })
    .int()
    .min(1, { error: "Elegí de 1 a 5 estrellas." })
    .max(5, { error: "Elegí de 1 a 5 estrellas." }),
  comment: z.string().trim().max(500, { error: "Usá como máximo 500 caracteres." }).optional().default(""),
});

const number = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** 4.5 → "4,5" */
export function formatRating(rating: number): string {
  return number.format(rating);
}

/** "★ 4,5 · 2 reseñas" */
export function ratingSummary(rating: number | null, reviews: number): string | null {
  if (!rating || reviews === 0) return null;
  return `★ ${formatRating(rating)} · ${reviews} ${reviews === 1 ? "reseña" : "reseñas"}`;
}

/** ¿Todavía se puede calificar una sesión completada en `completedAt`? */
export function canStillReview(completedAt: string | null, now: Date): boolean {
  if (!completedAt) return false;
  return new Date(completedAt).getTime() + REVIEW_WINDOW_DAYS * 86_400_000 > now.getTime();
}

const ERRORS: Record<string, string> = {
  review_closed: "El plazo para calificar esta clase ya venció.",
  already_reviewed: "Ya calificaste esta clase.",
  invalid_rating: "Elegí de 1 a 5 estrellas.",
  comment_too_long: "Usá como máximo 500 caracteres.",
  invalid_state: "Solo se pueden calificar clases completadas.",
  session_not_found: "No encontramos esa clase.",
};

export function reviewErrorMessage(dbMessage: string | undefined): string {
  const code = Object.keys(ERRORS).find((key) => dbMessage?.includes(key));
  return code ? ERRORS[code] : "No pudimos guardar tu reseña. Probá de nuevo.";
}
