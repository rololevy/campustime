"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

/** Último recurso: falló el layout raíz. No puede usar estilos ni componentes del sitio. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="es-AR">
      <body style={{ fontFamily: "system-ui, sans-serif", maxWidth: "32rem", margin: "4rem auto", padding: "0 1rem", textAlign: "center" }}>
        <h1>Algo salió mal</h1>
        <p>Ya nos llegó el aviso. Probá recargar la página en un rato.</p>
        {error.digest ? <p style={{ fontSize: "0.8rem", color: "#666" }}>Código del error: {error.digest}</p> : null}
        <p>
          {/* Recarga completa a propósito: si falló el layout raíz, la navegación del cliente tampoco es confiable. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/">Volver al inicio</a>
        </p>
      </body>
    </html>
  );
}
