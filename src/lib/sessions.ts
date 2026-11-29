import * as z from "zod";

import { formatCredits } from "./credits";
import { BLOCKED_MESSAGE } from "./moderation";
import { DURATIONS, toInstant } from "./scheduling";

export type SessionStatus = "requested" | "accepted" | "rejected" | "cancelled" | "expired" | "completed" | "disputed" | "refunded";

export type SessionItem = {
  id: string;
  status: SessionStatus;
  role: "teacher" | "learner";
  otherId: string;
  otherName: string;
  skillName: string;
  startsAt: string;
  durationMinutes: number;
  note: string | null;
  meetingUrl: string | null;
  paid: boolean;
  teacherConfirmedAt: string | null;
  completedAt: string | null;
  cancelledByMe: boolean;
  disputedByMe: boolean;
  disputeReason: string | null;
};

/** Dónde está la sesión desde el punto de vista de quien la mira. */
export type Stage =
  | "respond" // me pidieron una clase: aceptar o rechazar
  | "waiting_response" // pedí una clase y espero respuesta
  | "upcoming" // aceptada, todavía no empieza
  | "in_progress" // aceptada, está ocurriendo
  | "confirm" // terminó: confirmar o avisar un problema
  | "waiting_learner" // enseñé, confirmé y espero a quien aprendió
  | "disputed"
  | "past";

export type Group = "action" | "upcoming" | "review" | "past";

export const STAGE_GROUP: Record<Stage, Group> = {
  respond: "action",
  confirm: "action",
  waiting_response: "upcoming",
  upcoming: "upcoming",
  in_progress: "upcoming",
  waiting_learner: "upcoming",
  disputed: "review",
  past: "past",
};

export function sessionStage(session: Pick<SessionItem, "status" | "role" | "startsAt" | "durationMinutes" | "teacherConfirmedAt">, now: Date): Stage {
  const start = new Date(session.startsAt).getTime();
  const end = start + session.durationMinutes * 60_000;
  switch (session.status) {
    case "requested":
      return session.role === "teacher" ? "respond" : "waiting_response";
    case "accepted":
      if (now.getTime() < start) return "upcoming";
      if (now.getTime() < end) return "in_progress";
      return session.role === "teacher" && session.teacherConfirmedAt ? "waiting_learner" : "confirm";
    case "disputed":
      return "disputed";
    default:
      return "past";
  }
}

/** Cuántas sesiones esperan una acción de la persona. */
export function countPending(sessions: Parameters<typeof sessionStage>[0][], now: Date): number {
  return sessions.filter((session) => STAGE_GROUP[sessionStage(session, now)] === "action").length;
}

/** Texto del resultado de una sesión terminada. */
export function outcomeLabel(session: Pick<SessionItem, "status" | "role" | "paid" | "durationMinutes" | "cancelledByMe">): string {
  const credits = formatCredits(session.durationMinutes);
  switch (session.status) {
    case "completed":
      if (!session.paid) return "Completada sin pago (tope semanal de clases entre las mismas dos personas)";
      return session.role === "teacher" ? `Completada · ganaste ${credits}` : `Completada · usaste ${credits}`;
    case "rejected":
      return session.role === "teacher" ? "Le dijiste que no podías" : "No podía en ese horario. Se devolvieron los créditos reservados";
    case "cancelled":
      return session.cancelledByMe ? "La cancelaste" : "La otra persona la canceló";
    case "expired":
      return session.role === "teacher" ? "No respondiste a tiempo" : "Nadie respondió a tiempo. Se devolvieron los créditos reservados";
    case "refunded":
      return "Sin confirmar: se devolvieron los créditos";
    default:
      return "";
  }
}

const ERRORS: Record<string, string> = {
  blocked: BLOCKED_MESSAGE,
  not_authenticated: "Tu sesión venció. Volvé a ingresar.",
  not_accredited: "Necesitás estar acreditado para pedir o dar clases.",
  cannot_request_yourself: "No podés pedirte una clase a vos.",
  teacher_not_available: "Esta persona ya no está disponible para dar clases.",
  teacher_does_not_teach_skill: "Esta persona ya no enseña esa habilidad.",
  invalid_duration: "Elegí una duración válida.",
  invalid_start: "Elegí un horario con al menos una hora de anticipación.",
  outside_availability: "Ese horario ya no está dentro de su disponibilidad. Recargá la página.",
  time_conflict: "Ese horario se superpone con otra clase tuya o de esa persona. Elegí otro.",
  insufficient_credits: "No te alcanzan los créditos disponibles para esa duración.",
  session_not_found: "No encontramos esa sesión.",
  invalid_state: "La sesión cambió mientras tanto. Recargá la página.",
  invalid_meeting_url: "Pegá un link que empiece con https://",
  session_not_finished: "Vas a poder confirmar cuando termine la clase.",
  reason_required: "Contanos qué pasó, con al menos 10 caracteres.",
};

/** Mensaje para la persona a partir del error que devolvió la base. */
export function sessionErrorMessage(dbMessage: string | undefined): string {
  const code = Object.keys(ERRORS).find((key) => dbMessage?.includes(key));
  return code ? ERRORS[code] : "Algo salió mal. Probá de nuevo en un rato.";
}

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[03]0$/, { error: "Elegí un horario." });

export const requestSessionSchema = z
  .object({
    teacherId: z.uuid(),
    skillId: z.uuid({ error: "Elegí qué querés aprender." }),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Elegí un día." }),
    time: timeSchema,
    duration: z.coerce
      .number()
      .refine((value) => (DURATIONS as readonly number[]).includes(value), { error: "Elegí una duración válida." }),
    note: z.string().trim().max(500, { error: "Usá como máximo 500 caracteres." }).optional().default(""),
  })
  .transform(({ date, time, ...rest }) => ({ ...rest, startsAt: toInstant(date, time).toISOString() }));

export const meetingUrlSchema = z
  .string({ error: "Pegá el link de la videollamada." })
  .trim()
  .max(300, { error: "El link es demasiado largo." })
  .regex(/^https:\/\/\S+$/, { error: "Pegá un link que empiece con https://" })
  .refine((value) => URL.canParse(value), { error: "Ese link no parece válido." });

export const disputeReasonSchema = z
  .string({ error: "Contanos qué pasó." })
  .trim()
  .min(10, { error: "Contanos qué pasó, con al menos 10 caracteres." })
  .max(500, { error: "Usá como máximo 500 caracteres." });

/** Link de Jitsi Meet (gratis, sin cuenta) difícil de adivinar. */
export function jitsiUrl(random: string = crypto.randomUUID()): string {
  return `https://meet.jit.si/CampusTime-${random.replaceAll("-", "").slice(0, 20)}`;
}
