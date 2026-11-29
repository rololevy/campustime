import { formatTime, parseTime } from "./availability";

export const TIME_ZONE = "America/Argentina/Buenos_Aires";

/**
 * Argentina no usa horario de verano desde 2009, así que el offset es fijo.
 * Si eso cambiara, la base igual valida con la zona horaria real y rechaza el pedido.
 */
const OFFSET = "-03:00";

/** La base exige 1 hora de anticipación; dejamos 10 minutos de margen para completar el formulario. */
export const MIN_NOTICE_MINUTES = 70;
export const BOOKING_WINDOW_DAYS = 21;
export const DURATIONS = [30, 60, 90, 120] as const;

export type WeeklySlot = { weekday: number; start: string; end: string };
export type BookableDay = { date: string; times: string[] };

const isoDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Fecha (YYYY-MM-DD) en Argentina de un instante. */
export function localDate(instant: Date): string {
  return isoDate.format(instant);
}

function utcMidnight(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/** 1 = lunes … 7 = domingo. */
export function isoWeekday(date: string): number {
  const day = utcMidnight(date).getUTCDay();
  return day === 0 ? 7 : day;
}

export function addDays(date: string, days: number): string {
  const result = utcMidnight(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

/** Fecha y hora de Argentina → instante. */
export function toInstant(date: string, time: string): Date {
  return new Date(`${date}T${time}:00${OFFSET}`);
}

/** Días y horarios de inicio en los que se puede pedir una clase de `duration` minutos. */
export function bookableDays(slots: WeeklySlot[], now: Date, duration: number, days = BOOKING_WINDOW_DAYS): BookableDay[] {
  const earliest = now.getTime() + MIN_NOTICE_MINUTES * 60_000;
  const today = localDate(now);
  const result: BookableDay[] = [];
  for (let offset = 0; offset < days; offset++) {
    const date = addDays(today, offset);
    const weekday = isoWeekday(date);
    const times = new Set<number>();
    for (const slot of slots) {
      if (slot.weekday !== weekday) continue;
      for (let start = parseTime(slot.start); start + duration <= parseTime(slot.end); start += 30) {
        if (toInstant(date, formatTime(start)).getTime() >= earliest) times.add(start);
      }
    }
    if (times.size > 0) result.push({ date, times: [...times].sort((a, b) => a - b).map(formatTime) });
  }
  return result;
}

const weekdayName = new Intl.DateTimeFormat("es-AR", { weekday: "long", timeZone: TIME_ZONE });
const dayNumber = new Intl.DateTimeFormat("es-AR", { day: "numeric", timeZone: TIME_ZONE });
const monthName = new Intl.DateTimeFormat("es-AR", { month: "long", timeZone: TIME_ZONE });
const clock = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TIME_ZONE });

function dayLabel(instant: Date): string {
  return `${weekdayName.format(instant)} ${dayNumber.format(instant)} de ${monthName.format(instant)}`;
}

/** "2026-12-01" → "martes 1 de diciembre". */
export function formatDay(date: string): string {
  return dayLabel(toInstant(date, "12:00"));
}

/** "martes 1 de diciembre, 18:00 a 19:00" (hora de Argentina). */
export function formatSessionWhen(startsAt: string | Date, durationMinutes: number): string {
  const start = new Date(startsAt);
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  return `${dayLabel(start)}, ${clock.format(start)} a ${clock.format(end)}`;
}

/** 30 → "30 minutos", 60 → "1 hora", 90 → "1 h 30 min". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} minutos`;
  if (rest === 0) return hours === 1 ? "1 hora" : `${hours} horas`;
  return `${hours} h ${rest} min`;
}
