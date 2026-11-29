import "server-only";

import { formatTime, MAX_SLOTS, mergeSlot, parseTime, type Slot, type SlotRange } from "@/lib/availability";
import { createServerSupabase } from "@/lib/supabase/server";

type SlotRow = { id: string; weekday: number; start_time: string; end_time: string };

export async function listMyAvailability(userId: string): Promise<Slot[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("availability_slots")
    .select("id, weekday, start_time, end_time")
    .eq("user_id", userId)
    .order("weekday")
    .order("start_time");
  if (error) console.error("[disponibilidad] list:", error.message);
  return ((data as SlotRow[] | null) ?? []).map((row) => ({
    id: row.id,
    weekday: row.weekday,
    start: parseTime(row.start_time),
    end: parseTime(row.end_time),
  }));
}

/** Agrega una franja, fusionándola con las que se superponen o se tocan ese día. */
export async function addMySlot(userId: string, candidate: SlotRange): Promise<{ ok: boolean; message?: string }> {
  const existing = await listMyAvailability(userId);
  const merged = mergeSlot(existing, candidate);
  if (!merged) return { ok: true };
  if (existing.length - merged.absorbed.length >= MAX_SLOTS) {
    return { ok: false, message: `Podés cargar hasta ${MAX_SLOTS} franjas.` };
  }

  // Primero se inserta la franja fusionada y después se borran las absorbidas:
  // si falla el borrado, quedan franjas superpuestas, que no hacen daño.
  const supabase = await createServerSupabase();
  const { error } = await supabase.from("availability_slots").insert({
    user_id: userId,
    weekday: merged.range.weekday,
    start_time: formatTime(merged.range.start),
    end_time: formatTime(merged.range.end),
  });
  if (error) {
    console.error("[disponibilidad] insert:", error.message);
    return { ok: false, message: "No pudimos guardar la franja. Probá de nuevo." };
  }
  if (merged.absorbed.length > 0) {
    const { error: deleteError } = await supabase.from("availability_slots").delete().in("id", merged.absorbed);
    if (deleteError) console.error("[disponibilidad] merge delete:", deleteError.message);
  }
  return { ok: true };
}

export async function removeMySlot(userId: string, slotId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.from("availability_slots").delete().eq("id", slotId).eq("user_id", userId);
  if (error) console.error("[disponibilidad] remove:", error.message);
}
