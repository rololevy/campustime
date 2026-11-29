"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import * as z from "zod";

import { reportSchema } from "@/lib/moderation";
import { getSessionUserId } from "@/server/auth";
import { blockUser, reportUser, unblockUser } from "@/server/moderation";
import { notifyReport } from "@/server/session-notifications";

import type { ActionState } from "../inicio/actions";

const NOT_SIGNED_IN: ActionState = { status: "error", message: "Tu sesión venció. Volvé a ingresar." };
const userIdSchema = z.uuid();

export async function reportAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const parsed = reportSchema.safeParse({
    reportedId: formData.get("reportedId"),
    context: formData.get("context"),
    contextId: formData.get("contextId") || undefined,
    reason: formData.get("reason") ?? undefined,
    details: formData.get("details") ?? "",
    alsoBlock: formData.get("alsoBlock") === "on",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const result = await reportUser(parsed.data);
  if (!result.ok) return { status: "error", message: result.message };
  after(() => notifyReport(result.id));

  if (parsed.data.alsoBlock) {
    await blockUser(parsed.data.reportedId);
    refresh();
    return { status: "success", message: "Gracias por avisar. Moderación lo va a revisar, y ya no van a poder contactarse entre ustedes." };
  }
  return { status: "success", message: "Gracias por avisar. Moderación lo va a revisar y, si hace falta, va a tomar medidas." };
}

export async function blockAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const userId = userIdSchema.safeParse(formData.get("userId"));
  if (!userId.success) return { status: "error", message: "Persona inválida." };
  const result = await blockUser(userId.data);
  if (!result.ok) return { status: "error", message: "No pudimos bloquear a esta persona. Probá de nuevo." };
  refresh();
  return { status: "success" };
}

export async function unblockAction(formData: FormData): Promise<void> {
  if (!(await getSessionUserId())) return;
  const userId = userIdSchema.safeParse(formData.get("userId"));
  if (!userId.success) return;
  await unblockUser(userId.data);
  refresh();
}
