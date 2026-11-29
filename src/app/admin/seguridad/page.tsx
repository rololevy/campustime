import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { safeAdminNext } from "@/lib/admin";
import { siteConfig } from "@/config/site";
import { requireStaffRole } from "@/server/admin";
import { getSessionAal, getVerifiedTotpFactor } from "@/server/mfa";

import { EnrollForm, VerifyForm } from "./_components/mfa-forms";

export const metadata: Metadata = { title: "Verificación en dos pasos" };

export default function SecurityPage({ searchParams }: PageProps<"/admin/seguridad">) {
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Verificación en dos pasos</h1>
        <p className="mt-1 text-sm text-muted">
          El panel de moderación pide, además de tu sesión, un código de una app autenticadora en tu celular. Así, si alguien consiguiera tu sesión, igual no
          podría moderar.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Security searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Security({ searchParams }: { searchParams: PageProps<"/admin/seguridad">["searchParams"] }) {
  await requireStaffRole("/admin/seguridad");
  const [{ next }, factor, aal] = await Promise.all([searchParams, getVerifiedTotpFactor(), getSessionAal()]);
  const destination = safeAdminNext(next);

  if (factor && aal === "aal2") {
    return (
      <div className="space-y-4 rounded-2xl border border-border p-6">
        <p>
          <span className="font-medium text-success">✓ Activa.</span> Ya verificaste tu código en esta sesión.
        </p>
        <Link href="/admin" className="inline-block font-medium text-primary underline-offset-4 hover:underline">
          Ir al panel →
        </Link>
        <p className="text-sm text-muted">
          Si cambiás o perdés el celular, escribí a {siteConfig.contactEmail} para que borren tu app desde Supabase y puedas configurarla de nuevo.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border p-6">
      {factor ? (
        <>
          <p className="text-sm text-muted">Para entrar al panel en esta sesión, ingresá el código que muestra tu app.</p>
          <VerifyForm factorId={factor.id} next={destination} />
        </>
      ) : (
        <>
          <p className="text-sm">Es la primera vez: configurá una app autenticadora. Lleva un minuto y solo se hace una vez.</p>
          <EnrollForm next={destination} />
        </>
      )}
    </div>
  );
}
