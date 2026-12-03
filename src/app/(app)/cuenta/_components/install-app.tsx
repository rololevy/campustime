"use client";

import { useEffect, useState } from "react";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Mode = "unknown" | "installed" | "prompt" | "ios" | "manual";

const button =
  "inline-flex h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Instalar la app: en Chrome/Edge/Android usa el aviso del navegador; en iPhone
 * (Safari no lo tiene) muestra los pasos; si ya está instalada, lo dice.
 */
export function InstallApp() {
  const [mode, setMode] = useState<Mode>("unknown");
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true);
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    // Se decide después del primer render (en el servidor no hay window).
    const initial: Mode = standalone ? "installed" : ios ? "ios" : "manual";
    const timer = setTimeout(() => setMode((current) => (current === "unknown" ? initial : current)), 0);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
      setMode("prompt");
    };
    const onInstalled = () => setMode("installed");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    setPromptEvent(null);
    if (outcome === "accepted") setMode("installed");
  }

  if (mode === "installed") return <p className="text-sm text-muted">Ya la tenés instalada en este dispositivo.</p>;
  if (mode === "prompt") {
    return (
      <button type="button" onClick={install} className={button}>
        Instalar CampusTime
      </button>
    );
  }
  if (mode === "ios") {
    return (
      <p className="text-sm text-muted">
        En Safari, tocá <strong className="text-foreground">Compartir</strong> (el cuadrado con la flecha) y después{" "}
        <strong className="text-foreground">Agregar a inicio</strong>.
      </p>
    );
  }
  if (mode === "manual") {
    return (
      <p className="text-sm text-muted">
        Abrí el menú de tu navegador y elegí <strong className="text-foreground">Instalar CampusTime</strong> o{" "}
        <strong className="text-foreground">Agregar a la pantalla de inicio</strong>.
      </p>
    );
  }
  return null;
}
