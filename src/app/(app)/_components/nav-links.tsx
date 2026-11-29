"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { UNREAD_CHANGED_EVENT } from "@/lib/chat";

import { unreadCountAction } from "../mensajes/actions";

// En celular, "Inicio" se oculta: el logo ya lleva al inicio y así entra el resto del menú.
const LINKS = [
  { href: "/inicio", label: "Inicio", hideOnMobile: true },
  { href: "/buscar", label: "Buscar" },
  { href: "/sesiones", label: "Sesiones" },
  { href: "/mensajes", label: "Mensajes" },
  { href: "/cuenta", label: "Cuenta" },
] as const;

const POLL_MS = 60_000;

/** Navegación principal. La ruta actual se resalta cuando se conoce (en rutas dinámicas, después de cargar). */
export function NavLinks() {
  return (
    <Suspense fallback={<Links pathname={null} unread={0} />}>
      <ActiveLinks />
    </Suspense>
  );
}

function ActiveLinks() {
  const pathname = usePathname();
  return <Links pathname={pathname} unread={useUnreadCount(pathname)} />;
}

/** Mensajes sin leer: al cambiar de página, cuando el chat avisa y cada 60 s con la pestaña visible. */
function useUnreadCount(pathname: string): number {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let active = true;
    const update = () => {
      if (document.visibilityState !== "visible") return;
      unreadCountAction()
        .then((count) => active && setUnread(count))
        .catch(() => {});
    };
    update();
    const timer = setInterval(update, POLL_MS);
    window.addEventListener(UNREAD_CHANGED_EVENT, update);
    document.addEventListener("visibilitychange", update);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener(UNREAD_CHANGED_EVENT, update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [pathname]);
  return unread;
}

function Links({ pathname, unread }: { pathname: string | null; unread: number }) {
  return (
    <nav aria-label="Principal" className="flex items-center gap-0.5 sm:gap-1">
      {LINKS.map((link) => {
        const current = pathname !== null && (pathname === link.href || pathname.startsWith(`${link.href}/`));
        const badge = link.href === "/mensajes" && unread > 0 ? unread : 0;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={current ? "page" : undefined}
            className={`${"hideOnMobile" in link ? "max-sm:hidden " : ""}relative rounded-full px-1.5 py-1.5 text-sm font-medium text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-surface aria-[current=page]:text-foreground sm:px-3`}
          >
            {link.label}
            {badge > 0 ? (
              <span className="absolute -top-1 -right-1 grid min-w-4.5 place-items-center rounded-full bg-primary px-1 text-[10px] leading-4.5 font-semibold text-primary-foreground">
                {badge > 99 ? "99+" : badge}
                <span className="sr-only"> sin leer</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
