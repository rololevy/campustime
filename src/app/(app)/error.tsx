"use client";

import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { useEffect } from "react";

import { siteConfig } from "@/config/site";

/** Error inesperado en una página de la app: se registra en Sentry y se ofrece reintentar. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto max-w-xl space-y-4 py-10 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Algo salió mal</h1>
      <p className="text-muted">Ya nos llegó el aviso. Probá de nuevo; si sigue pasando, escribinos a {siteConfig.contactEmail}.</p>
      {error.digest ? <p className="text-xs text-muted">Código del error: {error.digest}</p> : null}
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={reset}
          className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover"
        >
          Reintentar
        </button>
        <Link href="/inicio" className="inline-flex h-11 items-center justify-center rounded-full border border-border px-5 font-medium hover:bg-surface">
          Ir al inicio
        </Link>
      </div>
    </div>
  );
}
