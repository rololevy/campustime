"use server";

import * as z from "zod";

import { getPushConfig } from "@/lib/env";
import { pushSubscriptionSchema } from "@/lib/push";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSessionUserId } from "@/server/auth";
import { pushToUsers } from "@/server/push";

type Result = { ok: true } | { ok: false; message: string };

/** Clave pública VAPID (o null si las notificaciones no están configuradas). Se lee en runtime. */
export async function getPushPublicKeyAction(): Promise<string | null> {
  return getPushConfig()?.publicKey ?? null;
}

/** Guarda la suscripción de este dispositivo para la persona en sesión. */
export async function savePushSubscriptionAction(input: unknown): Promise<Result> {
  if (!(await getSessionUserId())) return { ok: false, message: "Tu sesión venció. Volvé a ingresar." };
  if (!getPushConfig()) return { ok: false, message: "Las notificaciones todavía no están disponibles." };
  const parsed = pushSubscriptionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Este navegador usa un servicio de notificaciones que no reconocemos." };

  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.keys.p256dh,
    p_auth: parsed.data.keys.auth,
  });
  if (error) {
    console.error("[push] save_push_subscription:", error.message);
    return { ok: false, message: "No pudimos activar las notificaciones. Probá de nuevo." };
  }
  return { ok: true };
}

/** Saca este dispositivo (al desactivar o al salir de la cuenta). */
export async function deletePushSubscriptionAction(endpoint: unknown): Promise<Result> {
  const parsed = z.string().max(1000).safeParse(endpoint);
  if (!parsed.success || !(await getSessionUserId())) return { ok: true };
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("delete_push_subscription", { p_endpoint: parsed.data });
  if (error) console.error("[push] delete_push_subscription:", error.message);
  return { ok: true };
}

/** Una notificación de prueba a los dispositivos propios. */
export async function sendTestPushAction(): Promise<Result> {
  const userId = await getSessionUserId();
  if (!userId) return { ok: false, message: "Tu sesión venció. Volvé a ingresar." };
  await pushToUsers([userId], {
    title: "Las notificaciones andan",
    body: "Así te vamos a avisar de mensajes nuevos y de cambios en tus clases.",
    url: "/cuenta",
    tag: "prueba",
  });
  return { ok: true };
}
