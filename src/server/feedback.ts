import "server-only";

import { feedbackErrorMessage, type FeedbackKind, type FeedbackStatus } from "@/lib/feedback";
import { createServerSupabase } from "@/lib/supabase/server";

export type MyFeedback = {
  id: string;
  created_at: string;
  kind: FeedbackKind;
  body: string;
  status: FeedbackStatus;
  reply: string | null;
  replied_at: string | null;
};

/** Manda un comentario de la persona con sesión. */
export async function sendFeedback(input: { kind: FeedbackKind; body: string; page?: string }): Promise<{ ok: true } | { ok: false; message: string }> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("send_feedback", { p_kind: input.kind, p_body: input.body, p_page: input.page ?? null });
  if (error) {
    console.error("[comentarios] send_feedback:", error.message);
    return { ok: false, message: feedbackErrorMessage(error.message) };
  }
  return { ok: true };
}

/** Los comentarios de la persona con sesión, con las respuestas del equipo. */
export async function listMyFeedback(): Promise<MyFeedback[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("my_feedback");
  if (error) console.error("[comentarios] my_feedback:", error.message);
  return (data as MyFeedback[] | null) ?? [];
}
