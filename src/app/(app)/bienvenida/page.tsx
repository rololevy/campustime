import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { siteConfig } from "@/config/site";
import { safeNextPath } from "@/lib/validation/auth";
import { getCurrentUser } from "@/server/auth";

import { AcceptForm } from "./_components/accept-form";

export const metadata: Metadata = {
  title: "Antes de empezar",
  robots: { index: false },
};

export default function WelcomePage({ searchParams }: PageProps<"/bienvenida">) {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Antes de empezar</h1>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Welcome searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Welcome({ searchParams }: { searchParams: PageProps<"/bienvenida">["searchParams"] }) {
  const [{ next }, user] = await Promise.all([searchParams, getCurrentUser()]);
  const destination = safeNextPath(next);
  if (!user) redirect(`/ingresar?next=${encodeURIComponent(destination)}`);
  if (user.termsVersion === siteConfig.legalVersion) redirect(destination);

  const changed = user.termsVersion !== null;
  return (
    <div className="space-y-6">
      <p className="text-lg text-muted">
        {changed
          ? "Actualizamos los Términos y la Política de privacidad. Leé el resumen y aceptalos para seguir."
          : `${siteConfig.name} es un banco de tiempo entre personas de la comunidad universitaria. Estas son las reglas básicas:`}
      </p>
      <ul className="space-y-3 rounded-2xl border border-border p-6 text-sm leading-relaxed [&_strong]:text-foreground">
        <li>
          <strong>Los créditos no son dinero.</strong> No se compran ni se venden, ni se cambian por plata o favores. Se ganan enseñando y se usan para
          aprender.
        </li>
        <li>
          <strong>Se enseña, no se hacen trabajos ajenos.</strong> Está prohibido hacer o pedir que te hagan TPs, parciales, exámenes o cualquier trabajo que
          se evalúe.
        </li>
        <li>
          <strong>Las clases son virtuales.</strong> Cada persona elige la plataforma de videollamada. No compartas tu dirección ni datos que no hagan falta.
        </li>
        <li>
          <strong>Respeto.</strong> No se tolera acoso, discriminación, contenido sexual, amenazas ni spam. Podés reportar y bloquear a cualquiera.
        </li>
        <li>
          <strong>Tus datos son tuyos.</strong> No mostramos tu email a nadie, podés descargar todo lo que guardamos y borrar tu cuenta cuando quieras desde
          “Cuenta”.
        </li>
      </ul>
      <AcceptForm next={destination} />
    </div>
  );
}
