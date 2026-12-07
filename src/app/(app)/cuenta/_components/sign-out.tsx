"use client";

import { useTransition } from "react";

import { pushSupported, writePushOff } from "@/lib/push-client";

import { signOut } from "../../../(auth)/ingresar/actions";
import { deletePushSubscriptionAction } from "../push-actions";

/**
 * Salir de la cuenta. Antes, este dispositivo deja de recibir las
 * notificaciones de la cuenta (en una compu compartida, la próxima persona no
 * tiene que ver los avisos de la anterior).
 */
export function SignOutButton({ label, className }: { label: string; className: string }) {
  const [pending, startTransition] = useTransition();
  function leave() {
    startTransition(async () => {
      if (pushSupported()) {
        try {
          const registration = await navigator.serviceWorker.getRegistration("/");
          const subscription = await registration?.pushManager.getSubscription();
          if (subscription) {
            await deletePushSubscriptionAction(subscription.endpoint);
            await subscription.unsubscribe();
            writePushOff(true);
          }
        } catch {
          // Si falla, igual se sale: el servidor deja de usar la suscripción cuando el navegador la descarta.
        }
      }
      await signOut();
    });
  }
  return (
    <button type="button" onClick={leave} disabled={pending} className={className}>
      {pending ? "Saliendo…" : label}
    </button>
  );
}
