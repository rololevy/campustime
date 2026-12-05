import { addDays, localDate, toInstant } from "./scheduling";

/** Recordatorios de las clases del día siguiente. */

/** El día siguiente en Argentina: su fecha y el rango [desde, hasta) en instantes. */
export function tomorrowWindow(now: Date): { date: string; from: Date; to: Date } {
  const date = addDays(localDate(now), 1);
  return { date, from: toInstant(date, "00:00"), to: toInstant(addDays(date, 1), "00:00") };
}

/** Una fila por clase, como la devuelve claim_session_reminders. */
export type ClaimedSession = {
  session_id: string;
  starts_at: string;
  duration_minutes: number;
  meeting_url: string | null;
  skill_name: string;
  teacher_id: string;
  teacher_name: string;
  learner_id: string;
  learner_name: string;
};

export type ReminderItem = {
  role: "teach" | "learn";
  skillName: string;
  otherName: string;
  startsAt: string;
  durationMinutes: number;
  meetingUrl: string | null;
};

/** Agrupa por persona: cada una recibe un solo mail con todas sus clases del día, en orden. */
export function groupReminders(rows: ClaimedSession[]): Map<string, ReminderItem[]> {
  const byPerson = new Map<string, ReminderItem[]>();
  const add = (userId: string, item: ReminderItem) => byPerson.set(userId, [...(byPerson.get(userId) ?? []), item]);
  for (const row of rows) {
    const base = { skillName: row.skill_name, startsAt: row.starts_at, durationMinutes: row.duration_minutes, meetingUrl: row.meeting_url };
    add(row.teacher_id, { ...base, role: "teach", otherName: row.learner_name });
    add(row.learner_id, { ...base, role: "learn", otherName: row.teacher_name });
  }
  for (const items of byPerson.values()) items.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return byPerson;
}
