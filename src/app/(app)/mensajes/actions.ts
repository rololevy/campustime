"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import * as z from "zod";

import { MAX_MESSAGE_LENGTH } from "@/lib/chat";
import { getSessionUserId } from "@/server/auth";
import { notifyNewMessage } from "@/server/push";
import { markConversationRead, sendMessage, unreadMessagesCount } from "@/server/chat";

import type { ActionState } from "../inicio/actions";

const conversationIdSchema = z.uuid();
const bodySchema = z
  .string()
  .trim()
  .min(1, { error: "Escribí un mensaje." })
  .max(MAX_MESSAGE_LENGTH, { error: `Usá como máximo ${MAX_MESSAGE_LENGTH} caracteres.` });

export async function sendMessageAction(conversationId: string, body: string): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return { status: "error", message: "Tu sesión venció. Volvé a ingresar." };
  const id = conversationIdSchema.safeParse(conversationId);
  if (!id.success) return { status: "error", message: "Conversación inválida." };
  const text = bodySchema.safeParse(body);
  if (!text.success) return { status: "error", message: text.error.issues[0]?.message };

  const result = await sendMessage(id.data, text.data);
  if (!result.ok) return { status: "error", message: result.message };
  after(() => notifyNewMessage(id.data, userId, text.data));
  refresh();
  return { status: "success" };
}

export async function markReadAction(conversationId: string): Promise<void> {
  if (!(await getSessionUserId())) return;
  const id = conversationIdSchema.safeParse(conversationId);
  if (id.success) await markConversationRead(id.data);
}

/** Para el aviso del menú (se consulta cada 60 segundos). */
export async function unreadCountAction(): Promise<number> {
  if (!(await getSessionUserId())) return 0;
  return unreadMessagesCount();
}
