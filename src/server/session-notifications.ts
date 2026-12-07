import "server-only";

import { siteConfig } from "@/config/site";
import { sendEmail } from "@/lib/email/send";
import { formatCredits } from "@/lib/credits";
import {
  creditsAdjustedEmail,
  disputeModerationEmail,
  disputeSettledEmail,
  documentReviewedEmail,
  domainApprovedEmail,
  donationEmail,
  feedbackReplyEmail,
  reportModerationEmail,
  sessionEmail,
  suspensionEmail,
  type SessionEvent,
} from "@/lib/email/session-templates";
import { CONTEXT_LABELS, REASON_LABELS, type ReportReason } from "@/lib/moderation";
import { formatDuration, formatSessionWhen } from "@/lib/scheduling";
import { reportError } from "@/lib/observability/report";
import { sessionPush } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";

import { pushToUsers } from "./push";
import { SESSION_SELECT, toSessionItem } from "./sessions";

/**
 * Avisa por email y por notificación push a la otra persona de la sesión (y a
 * moderación si es una disputa). Corre después de responder (`after`), así que nunca falla la acción:
 * los errores solo se registran.
 */
export async function notifySession(sessionId: string, event: SessionEvent, actorId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.from("sessions").select(SESSION_SELECT).eq("id", sessionId).single();
    if (error || !data) throw new Error(error?.message ?? "sesión no encontrada");

    // Vista desde quien hizo la acción: `otherId` es quien recibe el aviso.
    const session = toSessionItem(data as unknown as Parameters<typeof toSessionItem>[0], actorId);
    const raw = data as unknown as { teacher: { display_name: string } | null; learner: { display_name: string } | null };
    const actor = (session.role === "teacher" ? raw.teacher : raw.learner)?.display_name.trim() || "Alguien de CampusTime";
    const when = formatSessionWhen(session.startsAt, session.durationMinutes);
    // El push va en paralelo y nunca falla (registra sus errores): si el mail falla, el aviso igual llega.
    const push = pushToUsers([session.otherId], sessionPush(event, actor, session.skillName, when, sessionId));

    const { data: recipient, error: userError } = await admin.auth.admin.getUserById(session.otherId);
    const to = recipient?.user?.email;
    if (userError || !to) {
      await push;
      throw new Error(userError?.message ?? "la otra persona no tiene email");
    }

    await sendEmail(
      sessionEmail(event, {
        to,
        actorName: actor,
        skillName: session.skillName,
        when,
        duration: formatDuration(session.durationMinutes),
        note: session.note,
        meetingUrl: session.meetingUrl,
        reason: session.disputeReason,
      }),
    );

    if (event === "disputed") {
      await sendEmail(
        disputeModerationEmail({
          to: siteConfig.contactEmail,
          sessionId,
          teacher: raw.teacher?.display_name ?? "?",
          learner: raw.learner?.display_name ?? "?",
          openedBy: actor,
          skillName: session.skillName,
          when,
          reason: session.disputeReason ?? "",
        }),
      );
    }
    await push;
  } catch (error) {
    reportError("email-sesion", error, { event, sessionId });
  }
}

/** Avisa por email a quien recibió un regalo de créditos. */
export async function notifyDonation(fromId: string, toId: string, minutes: number, memo: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const [{ data: from }, { data: recipient, error }] = await Promise.all([
      admin.from("profiles").select("display_name").eq("id", fromId).maybeSingle<{ display_name: string }>(),
      admin.auth.admin.getUserById(toId),
    ]);
    const to = recipient?.user?.email;
    if (error || !to) throw new Error(error?.message ?? "la persona no tiene email");
    await sendEmail(
      donationEmail({ to, actorName: from?.display_name.trim() || "Alguien de CampusTime", credits: formatCredits(minutes), memo: memo || null }),
    );
  } catch (error) {
    reportError("email-regalo", error, { toId });
  }
}

/** Avisa a moderación de un reporte nuevo (con la evidencia guardada). */
export async function notifyReport(reportId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("reports")
      .select(
        "id, context, reason, details, content_snapshot, reported_id, reporter:profiles!reports_reporter_id_fkey(display_name), reported:profiles!reports_reported_id_fkey(display_name)",
      )
      .eq("id", reportId)
      .single();
    if (error || !data) throw new Error(error?.message ?? "reporte no encontrado");
    const row = data as unknown as {
      id: string;
      context: keyof typeof CONTEXT_LABELS;
      reason: ReportReason;
      details: string | null;
      content_snapshot: string | null;
      reported_id: string;
      reporter: { display_name: string } | null;
      reported: { display_name: string } | null;
    };
    await sendEmail(
      reportModerationEmail({
        to: siteConfig.contactEmail,
        reportId: row.id,
        reporter: row.reporter?.display_name || "?",
        reported: row.reported?.display_name || "?",
        reportedId: row.reported_id,
        context: CONTEXT_LABELS[row.context],
        reason: REASON_LABELS[row.reason],
        details: row.details,
        snapshot: row.content_snapshot,
      }),
    );
  } catch (error) {
    reportError("email-reporte", error, { reportId });
  }
}

async function emailOf(userId: string): Promise<string | null> {
  const { data } = await createAdminClient().auth.admin.getUserById(userId);
  return data?.user?.email ?? null;
}

/** Avisa a la persona que fue suspendida. */
export async function notifySuspension(userId: string): Promise<void> {
  try {
    const to = await emailOf(userId);
    if (to) await sendEmail(suspensionEmail(to));
  } catch (error) {
    reportError("email-suspension", error, { userId });
  }
}

/** Avisa a las dos personas de la sesión cómo se resolvió la disputa. */
export async function notifyDisputeSettled(sessionId: string, paid: boolean): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.from("sessions").select("teacher_id, learner_id, starts_at, duration_minutes, skills(name)").eq("id", sessionId).single();
    if (error || !data) throw new Error(error?.message ?? "sesión no encontrada");
    const row = data as unknown as { teacher_id: string; learner_id: string; starts_at: string; duration_minutes: number; skills: { name: string } | null };
    for (const userId of [row.teacher_id, row.learner_id]) {
      const to = await emailOf(userId);
      if (!to) continue;
      await sendEmail(
        disputeSettledEmail({
          to,
          skillName: row.skills?.name ?? "una habilidad",
          when: formatSessionWhen(row.starts_at, row.duration_minutes),
          paid,
          credits: formatCredits(row.duration_minutes),
        }),
      );
    }
  } catch (error) {
    reportError("email-disputa", error, { sessionId });
  }
}

/** Avisa a quienes pidieron sumar el dominio que ya fue aprobado. */
export async function notifyDomainApproved(domain: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data } = await admin.from("domain_requests").select("requested_by").eq("domain", domain).eq("status", "approved");
    const people = [...new Set(((data as { requested_by: string }[] | null) ?? []).map((row) => row.requested_by))];
    for (const userId of people) {
      const to = await emailOf(userId);
      if (to) await sendEmail(domainApprovedEmail({ to, domain }));
    }
  } catch (error) {
    reportError("email-dominio", error, { domain });
  }
}

/** Le avisa a la persona cómo terminó la revisión de su constancia. */
export async function notifyDocumentReviewed(userId: string, approved: boolean, institution: string, note: string | null): Promise<void> {
  try {
    const to = await emailOf(userId);
    if (to) await sendEmail(documentReviewedEmail({ to, approved, institution, note }));
  } catch (error) {
    reportError("email-constancia", error, { userId });
  }
}

/** Le avisa a la persona que el equipo respondió su comentario. */
export async function notifyFeedbackReply(userId: string, body: string, reply: string): Promise<void> {
  try {
    const to = await emailOf(userId);
    if (to) await sendEmail(feedbackReplyEmail({ to, body, reply }));
  } catch (error) {
    reportError("email-comentario", error, { userId });
  }
}

/** Le avisa a la persona que el equipo ajustó sus créditos, con el motivo. */
export async function notifyCreditsAdjusted(userId: string, minutes: number, reason: string, balanceMinutes: number): Promise<void> {
  try {
    const to = await emailOf(userId);
    if (to) await sendEmail(creditsAdjustedEmail({ to, minutes, reason, balance: formatCredits(balanceMinutes) }));
  } catch (error) {
    reportError("email-ajuste", error, { userId });
  }
}
