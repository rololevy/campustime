import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Verificar un certificado",
  description: `Comprobá que un certificado de horas enseñadas de ${siteConfig.name} es auténtico.`,
};

export default function VerifyIndexPage({ searchParams }: PageProps<"/certificados">) {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Verificar un certificado</h1>
      <p className="mt-3 text-muted">
        Los certificados de horas enseñadas de {siteConfig.name} tienen un código de verificación. Escribilo acá para ver lo que dice el
        certificado original.
      </p>
      <Suspense fallback={null}>
        <GoToCode searchParams={searchParams} />
      </Suspense>
      <form action="/certificados" method="get" className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="codigo" className="mb-1.5 block text-sm font-medium">
            Código de verificación
          </label>
          <input
            id="codigo"
            name="codigo"
            required
            autoComplete="off"
            spellCheck={false}
            placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
            className="block w-full rounded-xl border border-border bg-background px-3.5 py-2.5 font-mono text-base text-foreground uppercase shadow-xs placeholder:text-muted focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40"
          />
        </div>
        <button
          type="submit"
          className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Verificar
        </button>
      </form>
    </div>
  );
}

/** El formulario manda ?codigo=…: se lleva a la página del certificado. */
async function GoToCode({ searchParams }: { searchParams: PageProps<"/certificados">["searchParams"] }) {
  const { codigo } = await searchParams;
  if (typeof codigo === "string") {
    const code = codigo.toUpperCase().replace(/[^0-9A-Z]/g, "");
    if (code) redirect(`/certificados/${code}`);
  }
  return null;
}
