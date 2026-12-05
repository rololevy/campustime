"use server";

import * as Sentry from "@sentry/nextjs";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { creditAdjustmentSchema, domainDecisionSchema, inviteWaveSchema, resolveReportSchema, settleDisputeSchema, suspensionSchema } from "@/lib/admin";
import { formatCredits } from "@/lib/credits";
import { documentReviewSchema } from "@/lib/documents";
import { feedbackUpdateSchema } from "@/lib/feedback";
import { adjustCredits, approveDomain, getMyStaffRole, listReports, rejectDomain, resolveReport, setSuspended, settleDispute, updateFeedback } from "@/server/admin";
import { getSessionAal } from "@/server/mfa";
import { getSessionUserId } from "@/server/auth";
import { reviewDocumentRequest, sweepDocumentFiles } from "@/server/documents";
import { notifyCreditsAdjusted, notifyDisputeSettled, notifyDocumentReviewed, notifyDomainApproved, notifyFeedbackReply, notifySuspension } from "@/server/session-notifications";
import { sendWaitlistWave } from "@/server/waitlist";

import type { ActionState } from "../(app)/inicio/actions";

const NOT_SIGNED_IN: ActionState = { status: "error", message: "Tu sesión venció. Volvé a ingresar." };

export async function resolveReportAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const parsed = resolveReportSchema.safeParse({
    reportId: formData.get("reportId"),
    decision: formData.get("decision"),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const { reportId, decision, note } = parsed.data;
  // La persona reportada se busca antes, para avisarle si se la suspende.
  const reported = decision === "suspend" ? (await listReports("open")).find((r) => r.id === reportId)?.reported_id : null;
  const result = await resolveReport(reportId, decision === "dismiss" ? "dismissed" : "resolved", note, decision === "suspend");
  if (!result.ok) return { status: "error", message: result.message };
  if (reported) after(() => notifySuspension(reported));
  refresh();
  return { status: "success" };
}

export async function setSuspensionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const parsed = suspensionSchema.safeParse({
    userId: formData.get("userId"),
    suspended: formData.get("suspended"),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const result = await setSuspended(parsed.data.userId, parsed.data.suspended, parsed.data.note);
  if (!result.ok) return { status: "error", message: result.message };
  if (parsed.data.suspended) after(() => notifySuspension(parsed.data.userId));
  refresh();
  return { status: "success" };
}

export async function settleDisputeAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const parsed = settleDisputeSchema.safeParse({
    sessionId: formData.get("sessionId"),
    decision: formData.get("decision"),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const pay = parsed.data.decision === "pay";
  const result = await settleDispute(parsed.data.sessionId, pay, parsed.data.note);
  if (!result.ok) return { status: "error", message: result.message };
  after(() => notifyDisputeSettled(parsed.data.sessionId, pay));
  refresh();
  return { status: "success" };
}

export async function domainDecisionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const parsed = domainDecisionSchema.safeParse({
    decision: formData.get("decision"),
    domain: formData.get("domain"),
    institutionId: formData.get("institutionId") ?? "",
    campusId: formData.get("campusId") ?? "",
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const input = parsed.data;
  if (input.decision === "approve") {
    const result = await approveDomain(input.domain, input.institutionId, input.campusId);
    if (!result.ok) return { status: "error", message: result.message };
    after(() => notifyDomainApproved(input.domain));
    // El pedido deja de estar pendiente y su tarjeta desaparece: el resultado se muestra arriba de la lista.
    redirect(`/admin/dominios?aprobado=${encodeURIComponent(input.domain)}&acreditadas=${result.value}`);
  }
  const result = await rejectDomain(input.domain, input.note);
  if (!result.ok) return { status: "error", message: result.message };
  redirect(`/admin/dominios?rechazado=${encodeURIComponent(input.domain)}`);
}

/** Aprueba (acredita) o rechaza una constancia; le avisa a la persona y borra el archivo. */
export async function reviewDocumentAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const parsed = documentReviewSchema.safeParse({
    id: formData.get("id"),
    decision: formData.get("decision"),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const result = await reviewDocumentRequest(parsed.data.id, parsed.data.decision === "approve", parsed.data.note);
  if (!result.ok) return { status: "error", message: result.message };
  const review = result.value;
  after(async () => {
    await sweepDocumentFiles();
    await notifyDocumentReviewed(review.user_id, review.approved, review.institution, review.note);
  });
  redirect(`/admin/constancias?revisada=${review.approved ? "aprobada" : "rechazada"}`);
}

/** Manda un error de prueba a Sentry para comprobar que el monitoreo funciona (solo el equipo). */
/** Suma o quita créditos con motivo; le avisa a la persona por mail. */
export async function adjustCreditsAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const parsed = creditAdjustmentSchema.safeParse({
    userId: formData.get("userId"),
    direction: formData.get("direction"),
    credits: String(formData.get("credits") ?? "").replace(",", "."),
    reason: formData.get("reason") ?? "",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const { userId, minutes, reason } = parsed.data;
  const result = await adjustCredits(userId, minutes, reason);
  if (!result.ok) return { status: "error", message: result.message };
  const balance = result.value.balance_minutes;
  after(() => notifyCreditsAdjusted(userId, minutes, reason, balance));
  refresh();
  return {
    status: "success",
    message: `Listo: ${minutes > 0 ? "sumaste" : "quitaste"} ${formatCredits(minutes)}. Saldo nuevo: ${formatCredits(balance)}. Le avisamos por mail.`,
  };
}

/** Cambia el estado de un comentario y, si hay texto, le responde a la persona (mail + app). */
export async function updateFeedbackAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const parsed = feedbackUpdateSchema.safeParse({ id: formData.get("id"), status: formData.get("status"), reply: formData.get("reply") ?? "" });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const { id, status, reply } = parsed.data;
  const result = await updateFeedback(id, status, reply);
  if (!result.ok) return { status: "error", message: result.message };
  const notify = result.value.notify;
  if (notify && reply) after(() => notifyFeedbackReply(notify, result.value.body, reply));
  refresh();
  return { status: "success", message: reply ? "Respuesta enviada." : undefined };
}

/** Manda una tanda de invitaciones a la lista de espera y vuelve con el resultado. */
export async function inviteWaitlistAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const parsed = inviteWaveSchema.safeParse({ count: formData.get("count"), institutionId: formData.get("institutionId") ?? "" });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const result = await sendWaitlistWave(parsed.data.count, parsed.data.institutionId);
  if (!result.ok) return { status: "error", message: result.message };
  redirect(`/admin/lista-de-espera?invitadas=${result.sent}&fallaron=${result.failed}`);
}

export async function sentryTestAction(): Promise<ActionState> {
  if (!(await getSessionUserId()) || !(await getMyStaffRole()) || (await getSessionAal()) !== "aal2") {
    return { status: "error", message: "No tenés permiso para hacer esto." };
  }
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return { status: "error", message: "Sentry no está configurado en este entorno." };
  const eventId = Sentry.captureException(new Error("Prueba de monitoreo enviada desde /admin"), { tags: { area: "prueba" } });
  const delivered = await Sentry.flush(5000);
  return delivered
    ? { status: "success", message: `Enviado. Buscalo en Sentry con el id ${eventId}.` }
    : { status: "error", message: "No se pudo confirmar el envío a Sentry." };
}
