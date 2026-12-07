"use client";

import { useEffect, useState, useTransition } from "react";

import { ensurePushSubscription, needsInstallForPush, pushSupported, writePushOff } from "@/lib/push-client";

import { deletePushSubscriptionAction, savePushSubscriptionAction, sendTestPushAction } from "../push-actions";

type Status = "checking" | "unavailable" | "unsupported" | "install" | "denied" | "off" | "on";

const button =
  "inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60";
const primary =
  "inline-flex h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60";

const TEXT: Record<Exclude<Status, "checking" | "off" | "on">, string> = {
  unavailable: "Las notificaciones todavía no están disponibles.",
  unsupported: "Este navegador no permite notificaciones. Probá con Chrome, Firefox, Edge o Safari actualizados.",
  install: "En iPhone y iPad, primero instalá la app (Compartir → Agregar a inicio) y activalas desde la app instalada.",
  denied: "Bloqueaste las notificaciones para este sitio. Para activarlas, habilitalas desde la configuración del navegador.",
};

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Activar o desactivar las notificaciones en este dispositivo (cada uno se activa por separado). */
export function PushSettings({ publicKey }: { publicKey: string | null }) {
  const [status, setStatus] = useState<Status>("checking");
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string }>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let next: Status;
      if (!publicKey) next = "unavailable";
      else if (!pushSupported()) next = needsInstallForPush() ? "install" : "unsupported";
      else if (Notification.permission === "denied") next = "denied";
      else next = Notification.permission === "granted" && (await currentSubscription()) ? "on" : "off";
      if (!cancelled) setStatus(next);
    })().catch(() => !cancelled && setStatus("off"));
    return () => {
      cancelled = true;
    };
  }, [publicKey]);

  function enable() {
    setMessage(undefined);
    startTransition(async () => {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setStatus(permission === "denied" ? "denied" : "off");
          return;
        }
        const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        await navigator.serviceWorker.ready;
        const subscription = await ensurePushSubscription(registration, publicKey as string);
        const result = await savePushSubscriptionAction(subscription.toJSON());
        if (!result.ok) {
          setMessage({ kind: "error", text: result.message });
          return;
        }
        writePushOff(false);
        setStatus("on");
        setMessage({ kind: "ok", text: "Listo: te vamos a avisar en este dispositivo." });
      } catch {
        setMessage({ kind: "error", text: "No pudimos activar las notificaciones en este navegador. Probá de nuevo." });
      }
    });
  }

  function disable() {
    setMessage(undefined);
    startTransition(async () => {
      const subscription = await currentSubscription().catch(() => null);
      if (subscription) {
        await deletePushSubscriptionAction(subscription.endpoint);
        await subscription.unsubscribe().catch(() => {});
      }
      writePushOff(true);
      setStatus("off");
      setMessage({ kind: "ok", text: "Desactivadas en este dispositivo." });
    });
  }

  function test() {
    setMessage(undefined);
    startTransition(async () => {
      const result = await sendTestPushAction();
      setMessage(result.ok ? { kind: "ok", text: "Te mandamos una. Si no llega en un rato, revisá que el sistema no tenga los avisos silenciados." } : { kind: "error", text: result.message });
    });
  }

  return (
    <div className="space-y-3">
      {status === "checking" ? <p className="text-sm text-muted">Revisando este dispositivo…</p> : null}
      {status in TEXT ? <p className="text-sm text-muted">{TEXT[status as keyof typeof TEXT]}</p> : null}
      {status === "off" ? (
        <button type="button" onClick={enable} disabled={pending} className={primary}>
          {pending ? "Activando…" : "Activar en este dispositivo"}
        </button>
      ) : null}
      {status === "on" ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="w-full text-sm font-medium text-success">✓ Activadas en este dispositivo.</p>
          <button type="button" onClick={test} disabled={pending} className={button}>
            Mandarme una de prueba
          </button>
          <button type="button" onClick={disable} disabled={pending} className={button}>
            Desactivar
          </button>
        </div>
      ) : null}
      {message ? (
        <p role={message.kind === "error" ? "alert" : "status"} className={`text-sm font-medium ${message.kind === "error" ? "text-danger" : "text-success"}`}>
          {message.text}
        </p>
      ) : null}
    </div>
  );
}
