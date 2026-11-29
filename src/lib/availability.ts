import * as z from "zod";

/** 1 = lunes … 7 = domingo, igual que `isodow` de Postgres. */
export const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const;

export const MAX_SLOTS = 28;

export type Slot = { id: string; weekday: number; start: number; end: number };
export type SlotRange = { weekday: number; start: number; end: number };

/** "14:30" o "14:30:00" → minutos desde la medianoche. */
export function parseTime(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

/** Minutos desde la medianoche → "14:30". */
export function formatTime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Horarios posibles, cada 30 minutos de 00:00 a 23:30. */
export const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => formatTime(i * 30));

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[03]0$/, { error: "Elegí un horario en punto o y media." });

export const slotSchema = z
  .object({
    weekday: z.coerce.number().int().min(1, { error: "Elegí un día." }).max(7, { error: "Elegí un día." }),
    start: timeSchema,
    end: timeSchema,
  })
  .transform(({ weekday, start, end }) => ({ weekday, start: parseTime(start), end: parseTime(end) }))
  .refine(({ start, end }) => end - start >= 30, { error: "La franja tiene que terminar después de empezar." });

/**
 * Suma una franja nueva a las existentes. Las que se superponen o se tocan el
 * mismo día se fusionan en una sola, porque una sesión tiene que caber entera
 * en una franja.
 */
export function mergeSlot(existing: Slot[], candidate: SlotRange): { range: SlotRange; absorbed: string[] } | null {
  const sameDay = existing.filter((slot) => slot.weekday === candidate.weekday);
  if (sameDay.some((slot) => slot.start <= candidate.start && slot.end >= candidate.end)) return null;

  const range = { ...candidate };
  const absorbed = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const slot of sameDay) {
      if (absorbed.has(slot.id) || slot.start > range.end || slot.end < range.start) continue;
      absorbed.add(slot.id);
      range.start = Math.min(range.start, slot.start);
      range.end = Math.max(range.end, slot.end);
      changed = true;
    }
  }
  return { range, absorbed: [...absorbed] };
}
