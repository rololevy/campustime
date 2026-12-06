import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { siteConfig } from "@/config/site";
import { formatCredits } from "@/lib/credits";
import { getPushConfig } from "@/lib/env";
import { requireMember } from "@/server/auth";
import { getMyCredits } from "@/server/credits";

import { DeleteAccount } from "./_components/delete-account";
import { InstallApp } from "./_components/install-app";
import { PushSettings } from "./_components/push-settings";
import { SignOutButton } from "./_components/sign-out";

export const metadata: Metadata = {
  title: "Tu cuenta",
  robots: { index: false },
};

const section = "space-y-3 rounded-2xl border border-border p-6";
const button =
  "inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const linkClass = "font-medium text-primary underline-offset-4 hover:underline";

export default function AccountPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Tu cuenta</h1>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Account />
      </Suspense>
    </div>
  );
}

async function Account() {
  const user = await requireMember("/cuenta");
  const credits = await getMyCredits(user.id, 1);

  return (
    <div className="space-y-6">
      <section aria-labelledby="datos" className={section}>
        <h2 id="datos" className="font-semibold">
          Tus datos
        </h2>
        <p className="text-sm text-muted">
          Entrás con <strong className="text-foreground">{user.email}</strong>. Tu nombre, tus habilidades y tus horarios se editan desde tu{" "}
          <Link href="/inicio" className={linkClass}>
            inicio
          </Link>
          .
        </p>
        <p className="text-sm text-muted">
          Aceptaste los{" "}
          <Link href="/terminos" className={linkClass}>
            Términos
          </Link>{" "}
          y la{" "}
          <Link href="/privacidad" className={linkClass}>
            Política de privacidad
          </Link>{" "}
          (versión {user.termsVersion}).
        </p>
      </section>

      <section aria-labelledby="descargar" className={section}>
        <h2 id="descargar" className="font-semibold">
          Descargar tus datos
        </h2>
        <p className="text-sm text-muted">
          Un archivo con todo lo que guardamos sobre vos: perfil, afiliaciones, habilidades, horarios, clases, chats, reseñas, créditos, bloqueos y
          reportes que hiciste.
        </p>
        {/* Descarga de archivo: un <a> común (no navegación del cliente). */}
        <a href="/api/mis-datos" download className={button}>
          Descargar (JSON)
        </a>
      </section>

      <section aria-labelledby="app" className={section}>
        <h2 id="app" className="font-semibold">
          {siteConfig.name} en tu celular
        </h2>
        <p className="text-sm text-muted">Instalala para abrirla desde la pantalla de inicio, como cualquier app.</p>
        <InstallApp />
      </section>

      <section aria-labelledby="notificaciones" className={section}>
        <h2 id="notificaciones" className="font-semibold">
          Notificaciones
        </h2>
        <p className="text-sm text-muted">
          Avisos en este dispositivo cuando te escriben o cuando cambia algo en tus clases (pedidos, respuestas, cancelaciones). Se activan por
          separado en cada celular o compu.
        </p>
        <PushSettings publicKey={getPushConfig()?.publicKey ?? null} />
      </section>

      <section aria-labelledby="sesion" className={section}>
        <h2 id="sesion" className="font-semibold">
          Sesión
        </h2>
        <SignOutButton label={`Salir de ${siteConfig.name}`} className={button} />
      </section>

      <section aria-labelledby="borrar" className={section}>
        <h2 id="borrar" className="font-semibold">
          Borrar tu cuenta
        </h2>
        <p className="text-sm text-muted">
          Podés borrar tu cuenta y tus datos cuando quieras. Si tenés dudas, escribinos a {siteConfig.contactEmail}.
        </p>
        <DeleteAccount balance={credits ? formatCredits(credits.summary.balance) : null} />
      </section>
    </div>
  );
}
