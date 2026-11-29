"use server";

import { refresh } from "next/cache";
import { after } from "next/server";

import { formatCredits } from "@/lib/credits";
import { donationSchema } from "@/lib/donations";
import { getSessionUserId } from "@/server/auth";
import { donateCredits } from "@/server/credits";
import { notifyDonation } from "@/server/session-notifications";

import type { ActionState } from "../../inicio/actions";

export async function donateAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return { status: "error", message: "Tu sesión venció. Volvé a ingresar." };
  const parsed = donationSchema.safeParse({
    toUserId: formData.get("toUserId"),
    minutes: formData.get("minutes"),
    memo: formData.get("memo") ?? "",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const { toUserId, minutes, memo } = parsed.data;
  const result = await donateCredits(toUserId, minutes, memo);
  if (!result.ok) return { status: "error", message: result.message };
  after(() => notifyDonation(userId, toUserId, minutes, memo));
  refresh();
  return { status: "success", message: `¡Listo! Le regalaste ${formatCredits(minutes)}.` };
}
