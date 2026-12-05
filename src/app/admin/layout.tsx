import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { getMyStaffRole } from "@/server/admin";
import { getCurrentUser } from "@/server/auth";

import { LogoMark } from "../(public)/_components/logo";

export const metadata: Metadata = {
  title: { default: "Moderación", template: "%s · Moderación" },
  robots: { index: false },
};

/** La navegación solo se muestra al equipo (cada página igual verifica el rol). */
async function AdminNav() {
  const user = await getCurrentUser();
  const role = user ? await getMyStaffRole() : null;
  if (!role) return null;
  const links = [
    { href: "/admin", label: "Resumen" },
    { href: "/admin/metricas", label: "Métricas" },
    { href: "/admin/reportes", label: "Reportes" },
    { href: "/admin/disputas", label: "Disputas" },
    { href: "/admin/comentarios", label: "Comentarios" },
    ...(role === "admin"
      ? [
          { href: "/admin/dominios", label: "Dominios" },
          { href: "/admin/constancias", label: "Constancias" },
          { href: "/admin/creditos", label: "Créditos" },
          { href: "/admin/lista-de-espera", label: "Lista de espera" },
        ]
      : []),
    { href: "/admin/registro", label: "Registro" },
  ];
  return (
    <nav aria-label="Moderación" className="flex flex-wrap gap-1">
      {links.map((link) => (
        <Link key={link.href} href={link.href} className="rounded-full px-3 py-1.5 text-sm font-medium text-muted hover:bg-surface hover:text-foreground">
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/admin" aria-label="Moderación: resumen">
              <LogoMark />
            </Link>
            <span className="font-semibold">Moderación</span>
          </div>
          <Suspense fallback={null}>
            <AdminNav />
          </Suspense>
          <Link href="/inicio" className="text-sm font-medium text-muted hover:text-foreground">
            Volver a CampusTime →
          </Link>
        </div>
      </header>
      <main id="contenido" className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>
    </>
  );
}
