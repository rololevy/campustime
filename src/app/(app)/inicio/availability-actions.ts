"use server";

import { refresh } from "next/cache";
import * as z from "zod";

import { slotSchema } from "@/lib/availability";
import { getSessionUserId } from "@/server/auth";
import { addMySlot, removeMySlot } from "@/server/availability";

import type { ActionState } from "./actions";

export async function addSlot(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return { status: "error", message: "Tu sesión venció. Volvé a ingresar." };

  const parsed = slotSchema.safeParse({
    weekday: formData.get("weekday"),
    start: formData.get("start"),
    end: formData.get("end"),
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const result = await addMySlot(userId, parsed.data);
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  return { status: "success" };
}

export async function removeSlot(formData: FormData): Promise<void> {
  const userId = await getSessionUserId();
  if (!userId) return;
  const slotId = z.uuid().safeParse(formData.get("slotId"));
  if (!slotId.success) return;
  await removeMySlot(userId, slotId.data);
  refresh();
}
