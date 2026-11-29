import { BLOCKED_MESSAGE } from "./moderation";
import { localDate, TIME_ZONE } from "./scheduling";

export const MAX_MESSAGE_LENGTH = 2000;

/** Evento del navegador: cambió la cantidad de mensajes sin leer. */
export const UNREAD_CHANGED_EVENT = "campustime:unread-changed";

export type ChatMessage = { id: string; body: string; mine: boolean; createdAt: string; pending?: boolean };

export type Segment = { type: "text" | "link"; value: string };

const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;

/** Separa el texto en partes y links (http/https) para mostrarlos clickeables. */
export function linkify(text: string): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    let url = match[0];
    const trailing = url.match(TRAILING_PUNCTUATION)?.[0] ?? "";
    url = url.slice(0, url.length - trailing.length);
    const start = match.index ?? 0;
    if (start > last) segments.push({ type: "text", value: text.slice(last, start) });
    segments.push({ type: "link", value: url });
    last = start + url.length;
  }
  if (last < text.length) segments.push({ type: "text", value: text.slice(last) });
  return segments;
}

const clock = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TIME_ZONE });
const shortDay = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short", timeZone: TIME_ZONE });
const longDay = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: TIME_ZONE });

/** Hora de un mensaje. */
export function formatClock(iso: string): string {
  return clock.format(new Date(iso));
}

/** Para la bandeja: "14:32" si es de hoy, "ayer" o "28 nov". */
export function formatInboxTime(iso: string, now: Date): string {
  const day = localDate(new Date(iso));
  const today = localDate(now);
  if (day === today) return formatClock(iso);
  if (day === localDate(new Date(now.getTime() - 86_400_000))) return "ayer";
  return shortDay.format(new Date(iso)).replace(".", "");
}

/** Separador de día en el chat: "Hoy", "Ayer" o "martes, 1 de diciembre". */
export function dayLabel(iso: string, now: Date): string {
  const day = localDate(new Date(iso));
  if (day === localDate(now)) return "Hoy";
  if (day === localDate(new Date(now.getTime() - 86_400_000))) return "Ayer";
  const text = longDay.format(new Date(iso));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const ERRORS: Record<string, string> = {
  blocked: BLOCKED_MESSAGE,
  conversation_not_found: "No encontramos esta conversación.",
  not_accredited: "Necesitás estar acreditado para escribir.",
  recipient_unavailable: "Esta persona ya no está disponible en CampusTime, así que no le podés escribir.",
  invalid_body: `Escribí un mensaje de hasta ${MAX_MESSAGE_LENGTH} caracteres.`,
  rate_limited: "Estás mandando muchos mensajes seguidos. Esperá un momento.",
};

export function chatErrorMessage(dbMessage: string | undefined): string {
  const code = Object.keys(ERRORS).find((key) => dbMessage?.includes(key));
  return code ? ERRORS[code] : "No pudimos mandar el mensaje. Probá de nuevo.";
}
