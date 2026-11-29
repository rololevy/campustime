import type { Metadata } from "next";
import Link from "next/link";

import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Cuenta borrada",
  robots: { index: false },
};

export default function AccountDeletedPage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Borramos tu cuenta</h1>
      <p className="mt-4 text-lg text-muted">
        Ya no hay datos tuyos en {siteConfig.name}, salvo los registros anónimos que necesitamos para que los créditos de las demás personas sigan en orden.
        Gracias por haber sido parte.
      </p>
      <p className="mt-8">
        <Link href="/" className="font-medium text-primary underline-offset-4 hover:underline">
          Volver al inicio
        </Link>
      </p>
    </div>
  );
}
