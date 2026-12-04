"use server";

import { refresh } from "next/cache";

import { feedbackSchema } from "@/lib/feedback";
import { getSessionUserId } from "@/server/auth";
import { sendFeedback } from "@/server/feedback";

import type { ActionState } from "../inicio/actions";

export async function sendFeedbackAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return { status: "error", message: "Tu sesión venció. Volvé a ingresar." };
  const parsed = feedbackSchema.safeParse({ kind: formData.get("kind"), body: formData.get("body"), page: formData.get("page") });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const result = await sendFeedback(parsed.data);
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  return { status: "success", message: "¡Gracias! Lo vamos a leer. Si te respondemos, te avisamos por mail y lo ves acá abajo." };
}
