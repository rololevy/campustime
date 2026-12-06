import * as z from "zod";

import type { SessionEvent } from "./email/session-templates";

/** Notificaciones push: qué se manda y cómo se valida una suscripción. */

export type PushPayload = {
  title: string;
  body: string;
  /** A dónde lleva al tocarla (ruta de la app). */
  url: string;
  /** Las del mismo tag se reemplazan en el dispositivo (no se apilan). */
  tag: string;
};

const PUSH_ENDPOINT = /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\//;

/** Lo que manda el navegador (PushSubscription.toJSON()). Mismas reglas que la base. */
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().max(1000).regex(PUSH_ENDPOINT, { error: "Servicio de notificaciones desconocido." }),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{80,100}=*$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{16,32}=*$/),
  }),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

export function messagePush(senderName: string, body: string, conversationId: string): PushPayload {
  return {
    title: clip(senderName || "Alguien", 60),
    body: clip(body, 140),
    url: `/mensajes/${conversationId}`,
    tag: `chat-${conversationId}`,
  };
}

const SESSION_TITLES: Record<SessionEvent, (actor: string, skill: string) => string> = {
  requested: (actor, skill) => `${actor} te pidió una clase de ${skill}`,
  accepted: (actor, skill) => `${actor} aceptó tu clase de ${skill}`,
  rejected: (actor, skill) => `${actor} no puede darte la clase de ${skill}`,
  cancelled: (actor, skill) => `${actor} canceló la clase de ${skill}`,
  teacher_confirmed: (actor, skill) => `${actor} confirmó que se dio la clase de ${skill}`,
  reviewed: (actor) => `${actor} te dejó una reseña`,
  disputed: (actor, skill) => `${actor} abrió una disputa por la clase de ${skill}`,
};

const SESSION_BODIES: Partial<Record<SessionEvent, string>> = {
  requested: "Respondé desde Sesiones.",
  teacher_confirmed: "Confirmala vos también o avisá si hubo un problema.",
  reviewed: "Mirala en tu perfil.",
};

export function sessionPush(event: SessionEvent, actorName: string, skillName: string, when: string, sessionId: string): PushPayload {
  return {
    title: clip(SESSION_TITLES[event](actorName || "Alguien", skillName), 100),
    body: clip(SESSION_BODIES[event] ? `${when}. ${SESSION_BODIES[event]}` : when, 140),
    url: "/sesiones",
    tag: `session-${sessionId}`,
  };
}

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
export type PushResults = { delivered: string[]; gone: string[]; failed: string[] };

/**
 * Manda a cada dispositivo con `send` y clasifica el resultado. 404 y 410
 * quieren decir que el navegador borró la suscripción: no tiene sentido
 * reintentar.
 */
export async function deliver(targets: PushTarget[], send: (target: PushTarget) => Promise<unknown>): Promise<PushResults> {
  const results: PushResults = { delivered: [], gone: [], failed: [] };
  const settled = await Promise.allSettled(targets.map((target) => send(target)));
  settled.forEach((result, index) => {
    const endpoint = targets[index].endpoint;
    if (result.status === "fulfilled") results.delivered.push(endpoint);
    else if ([404, 410].includes((result.reason as { statusCode?: number })?.statusCode ?? 0)) results.gone.push(endpoint);
    else results.failed.push(endpoint);
  });
  return results;
}
