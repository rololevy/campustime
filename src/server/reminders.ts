import "server-only";

import { classRemindersEmail } from "@/lib/email/session-templates";
import { sendEmail } from "@/lib/email/send";
import { reportError } from "@/lib/observability/report";
import { groupReminders, tomorrowWindow, type ClaimedSession, type ReminderItem } from "@/lib/reminders";
import { createAdminClient } from "@/lib/supabase/admin";

/** Emails en paralelo por tanda: rápido sin saturar la API de Brevo. */
const CONCURRENCY = 5;

export type ReminderRun = { date: string; sessions: number; people: number; sent: number; failed: number };

/**
 * Manda el recordatorio de las clases aceptadas de mañana (hora de Argentina):
 * un mail por persona con todas sus clases. La base marca cada clase al
 * reclamarla, así que correrlo dos veces no duplica mails.
 */
export async function sendTomorrowReminders(now = new Date()): Promise<ReminderRun> {
  const window = tomorrowWindow(now);
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("claim_session_reminders", {
    p_from: window.from.toISOString(),
    p_to: window.to.toISOString(),
  });
  if (error) throw new Error(`claim_session_reminders: ${error.message}`);

  const rows = (data as ClaimedSession[] | null) ?? [];
  const people = [...groupReminders(rows)];
  let failed = 0;
  for (let start = 0; start < people.length; start += CONCURRENCY) {
    const batch = people.slice(start, start + CONCURRENCY);
    const results = await Promise.allSettled(batch.map(([userId, items]) => remind(userId, items)));
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        failed += 1;
        reportError("email-recordatorio", result.reason, { userId: batch[index][0] });
      }
    });
  }
  return { date: window.date, sessions: rows.length, people: people.length, sent: people.length - failed, failed };
}

async function remind(userId: string, items: ReminderItem[]): Promise<void> {
  const { data, error } = await createAdminClient().auth.admin.getUserById(userId);
  const to = data?.user?.email;
  if (error || !to) throw new Error(`Sin email para la persona: ${error?.message ?? "no tiene"}`);
  await sendEmail(classRemindersEmail({ to, items }));
}
