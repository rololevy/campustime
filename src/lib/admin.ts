import * as z from "zod";

export type StaffRole = "admin" | "moderator";

export const ACTION_LABELS: Record<string, string> = {
  staff_role_granted: "Dio un rol del equipo",
  staff_role_revoked: "Quitó un rol del equipo",
  report_resolved: "Resolvió un reporte",
  report_dismissed: "Descartó un reporte",
  user_suspended: "Suspendió una cuenta",
  user_unsuspended: "Levantó una suspensión",
  dispute_paid: "Resolvió una disputa pagando a quien enseñó",
  dispute_refunded: "Resolvió una disputa devolviendo a quien aprendió",
  domain_approved: "Aprobó un dominio",
  domain_rejected: "Rechazó un dominio",
  waitlist_invited: "Mandó invitaciones a la lista de espera",
  waitlist_invites_failed: "Invitaciones que no salieron (volvieron a pendientes)",
  feedback_replied: "Respondió un comentario",
  credits_adjusted: "Ajustó créditos",
  document_approved: "Aprobó una constancia (acreditó a la persona)",
  document_rejected: "Rechazó una constancia",
};

export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

const note = z.string().trim().max(1000, { error: "Usá como máximo 1000 caracteres." }).optional().default("");

export const resolveReportSchema = z.object({
  reportId: z.uuid(),
  decision: z.enum(["dismiss", "resolve", "suspend"], { error: "Elegí qué hacer." }),
  note,
});

export const settleDisputeSchema = z.object({
  sessionId: z.uuid(),
  decision: z.enum(["pay", "refund"], { error: "Elegí qué hacer." }),
  note,
});

export const suspensionSchema = z.object({
  userId: z.uuid(),
  suspended: z.enum(["true", "false"]).transform((value) => value === "true"),
  note,
});

export const domainDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("approve"),
    domain: z.string().trim().toLowerCase().min(3),
    institutionId: z.uuid({ error: "Elegí la universidad." }),
    campusId: z
      .uuid()
      .optional()
      .or(z.literal("").transform(() => undefined)),
  }),
  z.object({ decision: z.literal("reject"), domain: z.string().trim().toLowerCase().min(3), note }),
]);

/** Ajuste de créditos: en créditos (de a 0,5) para el formulario, en minutos para la base. */
export const creditAdjustmentSchema = z
  .object({
    userId: z.uuid(),
    direction: z.enum(["add", "remove"], { error: "Elegí si sumás o quitás." }),
    credits: z.coerce
      .number({ error: "Indicá cuántos créditos." })
      .positive({ error: "Indicá cuántos créditos." })
      .max(20, { error: "Como máximo 20 créditos por ajuste." })
      .refine((value) => Number.isInteger(value * 2), { error: "Usá múltiplos de media hora (0,5 créditos)." }),
    reason: z.string().trim().min(5, { error: "Escribí el motivo (al menos 5 caracteres). Lo ve la persona." }).max(200, {
      error: "El motivo puede tener hasta 200 caracteres.",
    }),
  })
  .transform(({ userId, direction, credits, reason }) => ({
    userId,
    minutes: Math.round(credits * 60) * (direction === "add" ? 1 : -1),
    reason,
  }));

/** Una tanda de invitaciones a la lista de espera (sin universidad: de todas). */
export const inviteWaveSchema = z.object({
  count: z.coerce
    .number({ error: "Indicá cuántas invitaciones mandar." })
    .int({ error: "Indicá un número entero." })
    .min(1, { error: "Mandá al menos una invitación." })
    .max(500, { error: "Como máximo 500 por tanda." }),
  institutionId: z
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

const ERRORS: Record<string, string> = {
  daily_limit: "Ya se usó el cupo de invitaciones de las últimas 24 horas. Probá más tarde.",
  invalid_amount: "La cantidad no es válida.",
  not_found: "No lo encontramos. Recargá la página.",
  insufficient_credits: "No tiene tantos créditos disponibles: no se puede quitar más que su saldo menos lo reservado para clases.",
  reason_required: "Escribí el motivo (al menos 5 caracteres). Lo ve la persona.",
  // Antes que too_long: se busca por inclusión.
  reason_too_long: "El motivo puede tener hasta 200 caracteres.",
  mfa_required: "Tenés que verificar tu código de la app autenticadora otra vez.",
  forbidden: "No tenés permiso para hacer esto.",
  invalid_state: "Esto ya se resolvió mientras tanto. Recargá la página.",
  invalid_target: "No se puede aplicar a esta cuenta.",
  note_too_long: "Usá como máximo 1000 caracteres.",
  webmail_not_allowed: "Ese dominio es de un correo público (Gmail, Outlook…): no se puede aprobar.",
  // Después de note_too_long: se busca por inclusión y esta clave es más corta.
  too_long: "Usá como máximo 2000 caracteres.",
};

export function adminErrorMessage(dbMessage: string | undefined): string {
  const code = Object.keys(ERRORS).find((key) => dbMessage?.includes(key));
  return code ? ERRORS[code] : "No se pudo completar la acción. Probá de nuevo.";
}

/** Destino seguro después de verificar el segundo paso: solo rutas del panel. */
export function safeAdminNext(next: unknown): string {
  if (typeof next !== "string" || !/^\/admin(\/[a-z-]*)?$/.test(next)) return "/admin";
  return next === "/admin/seguridad" ? "/admin" : next;
}
