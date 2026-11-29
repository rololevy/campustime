"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const LINKS = [
  { href: "/inicio", label: "Inicio" },
  { href: "/buscar", label: "Buscar" },
  { href: "/sesiones", label: "Sesiones" },
] as const;

/** Navegación principal. La ruta actual se resalta cuando se conoce (en rutas dinámicas, después de cargar). */
export function NavLinks() {
  return (
    <Suspense fallback={<Links pathname={null} />}>
      <ActiveLinks />
    </Suspense>
  );
}

function ActiveLinks() {
  return <Links pathname={usePathname()} />;
}

function Links({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Principal" className="flex items-center gap-1">
      {LINKS.map((link) => {
        const current = pathname !== null && (pathname === link.href || pathname.startsWith(`${link.href}/`));
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={current ? "page" : undefined}
            className="rounded-full px-2.5 py-1.5 text-sm sm:px-3 font-medium text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-surface aria-[current=page]:text-foreground"
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
