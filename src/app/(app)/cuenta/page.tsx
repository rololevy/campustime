import type { Metadata } from "next";
import Link from "next/link";
import { cache, Suspense } from "react";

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

/** Una sola consulta por pedido para las partes que dependen de la persona. */
const loadAccount = cache(async () => {
  const user = await requireMember("/cuenta");
  const credits = await getMyCredits(user.id, 1);
  return { user, credits };
});

/** Lo fijo sale enseguida; solo esperan a la base los datos, las notificaciones y el borrado. */
export default function AccountPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Tu cuenta</h1>

      <section aria-labelledby="datos" className={section}>
        <h2 id="datos" className="font-semibold">
          Tus datos
        </h2>
        <Suspense fallback={<p className="text-sm text-muted">Cargando…</p>}>
          <YourData />
        </Suspense>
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
        <Suspense fallback={<p className="text-sm text-muted">Revisando este dispositivo…</p>}>
          <Notifications />
        </Suspense>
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
        <Suspense fallback={null}>
          <DeleteSection />
        </Suspense>
      </section>
    </div>
  );
}

async function YourData() {
  const { user } = await loadAccount();
  return (
    <>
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
    </>
  );
}

/** La clave pública se lee en cada pedido (no queda fija en el build). */
async function Notifications() {
  await loadAccount();
  return <PushSettings publicKey={getPushConfig()?.publicKey ?? null} />;
}

async function DeleteSection() {
  const { credits } = await loadAccount();
  return <DeleteAccount balance={credits ? formatCredits(credits.summary.balance) : null} />;
}
