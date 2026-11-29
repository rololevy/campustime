import "server-only";

import { reportErrorMessage, type ReportInput } from "@/lib/moderation";
import { createServerSupabase } from "@/lib/supabase/server";

export async function blockUser(userId: string): Promise<{ ok: boolean }> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("block_user", { p_user_id: userId });
  if (error) console.error("[moderación] block_user:", error.message);
  return { ok: !error };
}

export async function unblockUser(userId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("unblock_user", { p_user_id: userId });
  if (error) console.error("[moderación] unblock_user:", error.message);
}

export type BlockedPerson = { userId: string; name: string };

export async function listBlocked(): Promise<BlockedPerson[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("list_blocked");
  if (error) console.error("[moderación] list_blocked:", error.message);
  return ((data as { user_id: string; display_name: string }[] | null) ?? []).map((row) => ({
    userId: row.user_id,
    name: row.display_name.trim() || "Persona sin nombre",
  }));
}

/** ¿Bloqueé a esta persona? (RLS: solo se ven los bloqueos propios.) */
export async function isBlockedByMe(userId: string): Promise<boolean> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.from("blocks").select("blocked_id").eq("blocked_id", userId).maybeSingle();
  return Boolean(data);
}

export async function reportUser(input: ReportInput): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("report_user", {
    p_user_id: input.reportedId,
    p_context: input.context,
    p_context_id: input.contextId ?? null,
    p_reason: input.reason,
    p_details: input.details || null,
  });
  if (error || typeof data !== "string") {
    console.error("[moderación] report_user:", error?.message);
    return { ok: false, message: reportErrorMessage(error?.message) };
  }
  return { ok: true, id: data };
}
