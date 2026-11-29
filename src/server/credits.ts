import "server-only";

import { createServerSupabase } from "@/lib/supabase/server";

export type CreditSummary = { balance: number; held: number; available: number };
export type Movement = { id: string; kind: string; minutes: number; incoming: boolean; memo: string | null; createdAt: string };

type AccountRow = { id: string; balance_minutes: number; held_minutes: number };
type MovementRow = { id: string; kind: string; minutes: number; to_account: string | null; memo: string | null; created_at: string };

const MOVEMENTS_SHOWN = 20;

/** Saldo y últimos movimientos. `null` si la persona todavía no tiene cuenta (no se acreditó). */
export async function getMyCredits(userId: string): Promise<{ summary: CreditSummary; movements: Movement[] } | null> {
  const supabase = await createServerSupabase();
  const { data: account, error } = await supabase
    .from("credit_accounts")
    .select("id, balance_minutes, held_minutes")
    .eq("owner_id", userId)
    .maybeSingle<AccountRow>();
  if (error) console.error("[créditos] account:", error.message);
  if (!account) return null;

  // RLS ya limita a los movimientos propios.
  const { data, error: movementsError } = await supabase
    .from("credit_movements")
    .select("id, kind, minutes, to_account, memo, created_at")
    .order("created_at", { ascending: false })
    .limit(MOVEMENTS_SHOWN);
  if (movementsError) console.error("[créditos] movements:", movementsError.message);

  return {
    summary: {
      balance: account.balance_minutes,
      held: account.held_minutes,
      available: account.balance_minutes - account.held_minutes,
    },
    movements: ((data as MovementRow[] | null) ?? []).map((row) => ({
      id: row.id,
      kind: row.kind,
      minutes: row.minutes,
      incoming: row.to_account === account.id,
      memo: row.memo,
      createdAt: row.created_at,
    })),
  };
}
