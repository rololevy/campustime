"use client";

import { useEffect } from "react";

import { ensurePushSubscription, pushSupported, readPushOff } from "@/lib/push-client";

import { getPushPublicKeyAction, savePushSubscriptionAction } from "../cuenta/push-actions";

/**
 * Si la persona activó las notificaciones en este dispositivo, mantiene la
 * suscripción al día en el servidor (los navegadores a veces la cambian o la
 * vencen). No muestra nada y no pide permisos: solo actúa si ya estaban dados.
 */
export function PushSync() {
  useEffect(() => {
    if (!pushSupported() || Notification.permission !== "granted" || readPushOff()) return;
    (async () => {
      const registration = await navigator.serviceWorker.getRegistration("/");
      if (!registration) return;
      const publicKey = await getPushPublicKeyAction();
      if (!publicKey) return;
      const subscription = await ensurePushSubscription(registration, publicKey);
      await savePushSubscriptionAction(subscription.toJSON());
    })().catch(() => {});
  }, []);
  return null;
}
