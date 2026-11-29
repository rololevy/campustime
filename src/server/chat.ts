import "server-only";

import { chatErrorMessage, type ChatMessage } from "@/lib/chat";
import { createServerSupabase } from "@/lib/supabase/server";

export type ConversationSummary = {
  id: string;
  otherId: string;
  otherName: string;
  lastBody: string | null;
  lastAt: string;
  lastFromMe: boolean;
  unread: number;
};

type InboxRow = {
  id: string;
  other_id: string;
  other_name: string;
  last_body: string | null;
  last_at: string;
  last_from_me: boolean;
  unread: number;
};

export async function listConversations(): Promise<ConversationSummary[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("list_conversations");
  if (error) console.error("[chat] list_conversations:", error.message);
  return ((data as InboxRow[] | null) ?? []).map((row) => ({
    id: row.id,
    otherId: row.other_id,
    otherName: row.other_name.trim() || "Persona sin nombre",
    lastBody: row.last_body,
    lastAt: row.last_at,
    lastFromMe: row.last_from_me,
    unread: row.unread,
  }));
}

/** Conversación por persona (para enlazar el chat desde sesiones y perfiles). */
export async function conversationsByPerson(): Promise<Map<string, string>> {
  return new Map((await listConversations()).map((c) => [c.otherId, c.id]));
}

const MESSAGES_SHOWN = 200;

export type Conversation = { id: string; otherId: string; otherName: string; blockedByMe: boolean; messages: ChatMessage[] };

export async function getConversation(conversationId: string, userId: string): Promise<Conversation | null> {
  const supabase = await createServerSupabase();
  const { data: conversation } = await supabase
    .from("conversations")
    .select("id, user_a, user_b")
    .eq("id", conversationId)
    .maybeSingle<{ id: string; user_a: string; user_b: string }>();
  if (!conversation) return null;

  const otherId = conversation.user_a === userId ? conversation.user_b : conversation.user_a;
  const [{ data: rows, error }, { data: profile }, { data: block }] = await Promise.all([
    supabase
      .from("messages")
      .select("id, body, sender_id, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(MESSAGES_SHOWN),
    // RLS: el nombre se ve si las dos personas siguen acreditadas.
    supabase.from("profiles").select("display_name").eq("id", otherId).maybeSingle<{ display_name: string }>(),
    // RLS: solo se ven los bloqueos propios.
    supabase.from("blocks").select("blocked_id").eq("blocked_id", otherId).maybeSingle(),
  ]);
  if (error) console.error("[chat] messages:", error.message);

  return {
    id: conversation.id,
    otherId,
    blockedByMe: Boolean(block),
    otherName: profile ? profile.display_name.trim() || "Persona sin nombre" : "Una persona que ya no está en CampusTime",
    messages: ((rows as { id: string; body: string; sender_id: string | null; created_at: string }[] | null) ?? [])
      .toReversed()
      .map((row) => ({ id: row.id, body: row.body, mine: row.sender_id === userId, createdAt: row.created_at })),
  };
}

export async function sendMessage(conversationId: string, body: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("send_message", { p_conversation_id: conversationId, p_body: body });
  if (error) {
    console.error("[chat] send_message:", error.message);
    return { ok: false, message: chatErrorMessage(error.message) };
  }
  return { ok: true };
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("mark_conversation_read", { p_conversation_id: conversationId });
  if (error) console.error("[chat] mark_conversation_read:", error.message);
}

export async function unreadMessagesCount(): Promise<number> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("unread_messages_count");
  if (error) console.error("[chat] unread_messages_count:", error.message);
  return typeof data === "number" ? data : 0;
}
