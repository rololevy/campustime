import * as z from "zod";

export const REPORT_REASONS = ["harassment", "inappropriate", "academic_dishonesty", "fraud", "spam", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REASON_LABELS: Record<ReportReason, string> = {
  harassment: "Acoso, insultos o amenazas",
  inappropriate: "Contenido sexual o inapropiado",
  academic_dishonesty: "Pide que le hagan trabajos o exámenes",
  fraud: "Fraude con créditos o clases que no ocurrieron",
  spam: "Spam o publicidad",
  other: "Otro motivo",
};

export const REPORT_CONTEXTS = ["profile", "message", "review"] as const;
export type ReportContext = (typeof REPORT_CONTEXTS)[number];

export const CONTEXT_LABELS: Record<ReportContext | "session", string> = {
  profile: "perfil",
  message: "mensaje",
  review: "reseña",
  session: "sesión",
};

export const reportSchema = z
  .object({
    reportedId: z.uuid(),
    context: z.enum(REPORT_CONTEXTS),
    contextId: z.uuid().optional(),
    reason: z.enum(REPORT_REASONS, { error: "Elegí un motivo." }),
    details: z.string().trim().max(1000, { error: "Usá como máximo 1000 caracteres." }).optional().default(""),
    alsoBlock: z.boolean().default(false),
  })
  .refine((value) => value.reason !== "other" || value.details.length > 0, {
    error: "Contanos qué pasó.",
    path: ["details"],
  })
  .refine((value) => (value.context === "profile") === (value.contextId === undefined), {
    error: "Falta indicar qué se reporta.",
    path: ["contextId"],
  });

export type ReportInput = z.output<typeof reportSchema>;

const ERRORS: Record<string, string> = {
  not_accredited: "Necesitás estar acreditado para reportar.",
  invalid_target: "No se puede reportar a esta persona.",
  invalid_context: "No encontramos lo que querés reportar.",
  details_required: "Contanos qué pasó.",
  details_too_long: "Usá como máximo 1000 caracteres.",
  already_reported: "Ya lo reportaste: moderación lo está revisando.",
  rate_limited: "Hiciste muchos reportes hoy. Si es urgente, escribinos a contacto@campustime.com.ar.",
};

export function reportErrorMessage(dbMessage: string | undefined): string {
  const code = Object.keys(ERRORS).find((key) => dbMessage?.includes(key));
  return code ? ERRORS[code] : "No pudimos enviar el reporte. Probá de nuevo.";
}

/** Mensaje cuando una acción falla por un bloqueo (sin decir quién bloqueó a quién). */
export const BLOCKED_MESSAGE = "No pueden coordinar entre ustedes: hay un bloqueo de por medio.";
