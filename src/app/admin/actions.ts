"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { domainDecisionSchema, resolveReportSchema, settleDisputeSchema, suspensionSchema } from "@/lib/admin";
import { approveDomain, listReports, rejectDomain, resolveReport, setSuspended, settleDispute } from "@/server/admin";
import { getSessionUserId } from "@/server/auth";
import { notifyDisputeSettled, notifyDomainApproved, notifySuspension } from "@/server/session-notifications";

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
