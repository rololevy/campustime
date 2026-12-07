import "server-only";

import webpush from "web-push";

import { getPushConfig } from "@/lib/env";
import { reportError } from "@/lib/observability/report";
import { deliver, messagePush, type PushPayload, type PushTarget } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";

/** Si la otra persona leyó el chat hace menos que esto, está adentro: no se le manda push. */
const ACTIVE_IN_CHAT_MS = 2 * 60_000;

/**
 * Manda una notificación a todos los dispositivos de esas personas. Nunca
 * falla: los errores van a Sentry. Las suscripciones que ya no existen se borran.
 */
export async function pushToUsers(userIds: string[], payload: PushPayload): Promise<void> {
  const config = getPushConfig();
  if (!config || userIds.length === 0) return;
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("push_targets", { p_user_ids: userIds });
    if (error) throw new Error(`push_targets: ${error.message}`);
    const targets = (data as PushTarget[] | null) ?? [];
    if (targets.length === 0) return;

    const body = JSON.stringify(payload);
    const results = await deliver(targets, (target) =>
      webpush.sendNotification({ endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, body, {
        vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
        TTL: 24 * 60 * 60,
        urgency: "normal",
      }),
    );
    const recorded = await admin.rpc("record_push_results", { p_delivered: results.delivered, p_gone: results.gone, p_failed: results.failed });
    if (recorded.error) throw new Error(`record_push_results: ${recorded.error.message}`);
    if (results.failed.length > 0) reportError("push", new Error(`Fallaron ${results.failed.length} de ${targets.length} avisos push`), { tag: payload.tag });
  } catch (error) {
    reportError("push", error, { tag: payload.tag });
  }
}

/** Avisa del mensaje nuevo a la otra persona del chat, salvo que esté mirando la conversación. */
export async function notifyNewMessage(conversationId: string, senderId: string, body: string): Promise<void> {
  if (!getPushConfig()) return;
  try {
    const admin = createAdminClient();
    const { data: conversation, error } = await admin
      .from("conversations")
      .select("user_a, user_b, user_a_read_at, user_b_read_at")
      .eq("id", conversationId)
      .single();
    if (error || !conversation) throw new Error(error?.message ?? "conversación no encontrada");
    const recipientIsA = conversation.user_b === senderId;
    const recipient = recipientIsA ? conversation.user_a : conversation.user_b;
    const readAt = recipientIsA ? conversation.user_a_read_at : conversation.user_b_read_at;
    if (readAt && Date.now() - new Date(readAt).getTime() < ACTIVE_IN_CHAT_MS) return;

    const { data: sender } = await admin.from("profiles").select("display_name").eq("id", senderId).single();
    await pushToUsers([recipient], messagePush(sender?.display_name?.trim() || "Alguien", body, conversationId));
  } catch (error) {
    reportError("push-mensaje", error, { conversationId });
  }
}
