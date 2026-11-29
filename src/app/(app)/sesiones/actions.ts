"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import * as z from "zod";

import { reviewSchema } from "@/lib/reviews";
import { disputeReasonSchema, meetingUrlSchema, requestSessionSchema } from "@/lib/sessions";
import { getSessionUserId } from "@/server/auth";
import { submitReview } from "@/server/reviews";
import { notifySession } from "@/server/session-notifications";
import { cancelSession, confirmSession, openDispute, requestSession, respondSession } from "@/server/sessions";

import type { ActionState } from "../inicio/actions";

const NOT_SIGNED_IN: ActionState = { status: "error", message: "Tu sesión venció. Volvé a ingresar." };
const sessionIdSchema = z.uuid();

function firstIssue(error: z.ZodError): ActionState {
  return { status: "error", message: error.issues[0]?.message };
}

export async function requestSessionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return NOT_SIGNED_IN;

  const parsed = requestSessionSchema.safeParse({
    teacherId: formData.get("teacherId"),
    skillId: formData.get("skillId"),
    date: formData.get("date"),
    time: formData.get("time"),
    duration: formData.get("duration"),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return firstIssue(parsed.error);

  const result = await requestSession(parsed.data);
  if (!result.ok) return { status: "error", message: result.message };
  after(() => notifySession(result.value, "requested", userId));
  redirect("/sesiones?pedida=1");
}

export async function respondSessionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return NOT_SIGNED_IN;
  const sessionId = sessionIdSchema.safeParse(formData.get("sessionId"));
  if (!sessionId.success) return { status: "error", message: "Sesión inválida." };

  const decision = formData.get("decision");
  if (decision !== "accept" && decision !== "reject") return { status: "error", message: "Elegí aceptar o rechazar." };
  const accept = decision === "accept";
  let meetingUrl: string | undefined;
  if (accept) {
    const url = meetingUrlSchema.safeParse(formData.get("meetingUrl"));
    if (!url.success) return firstIssue(url.error);
    meetingUrl = url.data;
  }

  const result = await respondSession(sessionId.data, accept, meetingUrl);
  if (!result.ok) return { status: "error", message: result.message };
  after(() => notifySession(sessionId.data, accept ? "accepted" : "rejected", userId));
  refresh();
  return { status: "success" };
}

export async function cancelSessionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return NOT_SIGNED_IN;
  const sessionId = sessionIdSchema.safeParse(formData.get("sessionId"));
  if (!sessionId.success) return { status: "error", message: "Sesión inválida." };

  const result = await cancelSession(sessionId.data);
  if (!result.ok) return { status: "error", message: result.message };
  after(() => notifySession(sessionId.data, "cancelled", userId));
  refresh();
  return { status: "success" };
}

export async function confirmSessionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return NOT_SIGNED_IN;
  const sessionId = sessionIdSchema.safeParse(formData.get("sessionId"));
  if (!sessionId.success) return { status: "error", message: "Sesión inválida." };

  const result = await confirmSession(sessionId.data);
  if (!result.ok) return { status: "error", message: result.message };
  if (result.value === "waiting_for_learner") after(() => notifySession(sessionId.data, "teacher_confirmed", userId));
  refresh();
  return { status: "success" };
}

export async function disputeSessionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return NOT_SIGNED_IN;
  const sessionId = sessionIdSchema.safeParse(formData.get("sessionId"));
  if (!sessionId.success) return { status: "error", message: "Sesión inválida." };
  const reason = disputeReasonSchema.safeParse(formData.get("reason"));
  if (!reason.success) return firstIssue(reason.error);

  const result = await openDispute(sessionId.data, reason.data);
  if (!result.ok) return { status: "error", message: result.message };
  after(() => notifySession(sessionId.data, "disputed", userId));
  refresh();
  return { status: "success" };
}

export async function reviewSessionAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return NOT_SIGNED_IN;
  const parsed = reviewSchema.safeParse({
    sessionId: formData.get("sessionId"),
    rating: formData.get("rating") ?? "",
    comment: formData.get("comment") ?? "",
  });
  if (!parsed.success) return firstIssue(parsed.error);

  const result = await submitReview(parsed.data.sessionId, parsed.data.rating, parsed.data.comment);
  if (!result.ok) return { status: "error", message: result.message };
  // Si la otra persona todavía no calificó, le avisamos (doble ciego).
  if (!result.published) after(() => notifySession(parsed.data.sessionId, "reviewed", userId));
  refresh();
  return { status: "success" };
}
