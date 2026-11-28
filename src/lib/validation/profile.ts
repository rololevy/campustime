import * as z from "zod";

import { MEMBER_ROLES } from "./waitlist";

export const profileSchema = z.object({
  displayName: z
    .string({ error: "Contanos cómo te llamás." })
    .trim()
    .min(2, { error: "Usá al menos 2 caracteres." })
    .max(60, { error: "Usá como máximo 60 caracteres." }),
  roleType: z.enum(MEMBER_ROLES, { error: "Elegí una opción." }),
});

export const domainRequestSchema = z.object({
  universityName: z
    .string({ error: "Contanos en qué universidad estás." })
    .trim()
    .min(2, { error: "Contanos en qué universidad estás." })
    .max(160, { error: "Usá como máximo 160 caracteres." }),
  campusName: z
    .string()
    .trim()
    .max(120, { error: "Usá como máximo 120 caracteres." })
    .transform((v) => (v === "" ? undefined : v))
    .optional(),
});

/** Mensajes para los errores que devuelve request_affiliation_code. */
export function affiliationCodeErrorMessage(dbMessage: string): string {
  if (dbMessage.includes("webmail_not_allowed"))
    return "Ese es un email personal. Usá el que te dio tu universidad (por ejemplo, el de alumnos).";
  if (dbMessage.includes("email_in_use")) return "Ese email institucional ya está acreditando otra cuenta.";
  if (dbMessage.includes("already_affiliated")) return "Ya estás acreditado con ese email.";
  if (dbMessage.includes("rate_limited")) return "Pediste muchos códigos. Esperá un rato y volvé a intentar.";
  if (dbMessage.includes("invalid_email")) return "Revisá el email: no parece válido.";
  return "No pudimos mandarte el código. Probá de nuevo en unos minutos.";
}

/** Mensajes para los estados que devuelve verify_affiliation_code. */
export function verificationMessage(status: string): string {
  switch (status) {
    case "invalid":
      return "El código no es correcto. Revisalo y probá de nuevo.";
    case "expired":
      return "El código venció. Pedí uno nuevo.";
    case "too_many_attempts":
      return "Hubo demasiados intentos con ese código. Pedí uno nuevo.";
    case "no_code":
      return "No hay un código pendiente. Pedí uno nuevo.";
    case "email_in_use":
      return "Ese email institucional ya está acreditando otra cuenta.";
    default:
      return "No pudimos verificar el código. Probá de nuevo.";
  }
}
