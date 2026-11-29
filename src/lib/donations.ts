import * as z from "zod";

import { BLOCKED_MESSAGE } from "./moderation";

/** Montos que se ofrecen, en minutos (la base exige múltiplos de 30). */
export const DONATION_AMOUNTS = [30, 60, 90, 120] as const;

export const donationSchema = z.object({
  toUserId: z.uuid(),
  minutes: z.coerce
    .number()
    .refine((value) => (DONATION_AMOUNTS as readonly number[]).includes(value), { error: "Elegí cuánto querés regalar." }),
  memo: z.string().trim().max(200, { error: "Usá como máximo 200 caracteres." }).optional().default(""),
});

const ERRORS: Record<string, string> = {
  blocked: BLOCKED_MESSAGE,
  not_accredited: "Necesitás estar acreditado para regalar créditos.",
  invalid_recipient: "No le podés regalar créditos a esta persona.",
  invalid_amount: "Elegí cuánto querés regalar.",
  donation_limit_reached: "Llegaste al tope de regalos de los últimos 30 días (5 créditos).",
  insufficient_credits: "No te alcanzan los créditos disponibles.",
};

export function donationErrorMessage(dbMessage: string | undefined): string {
  const code = Object.keys(ERRORS).find((key) => dbMessage?.includes(key));
  return code ? ERRORS[code] : "No pudimos hacer el regalo. Probá de nuevo.";
}
