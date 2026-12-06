import Link from "next/link";

import { siteConfig } from "@/config/site";

import { LogoMark } from "../(public)/_components/logo";

import { FeedbackLink } from "./_components/feedback-link";
import { NavLinks } from "./_components/nav-links";
import { PushSync } from "./_components/push-sync";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
          <Link href="/inicio" aria-label={`${siteConfig.name}: inicio`} className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
            <span className="flex items-center gap-2.5">
              <LogoMark />
              {/* En celular solo el ícono, para que entre la navegación. */}
              <span className="hidden text-lg font-semibold tracking-tight sm:inline">{siteConfig.name}</span>
            </span>
          </Link>
          <NavLinks />
        </div>
      </header>
      <PushSync />
      <main id="contenido" className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        {children}
      </main>
      <footer className="border-t border-border">
        <nav aria-label="Pie de página" className="mx-auto flex max-w-4xl flex-wrap gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted sm:px-6">
          <FeedbackLink className="hover:text-foreground" />
          <Link href="/terminos" className="hover:text-foreground">
            Términos
          </Link>
          <Link href="/privacidad" className="hover:text-foreground">
            Privacidad
          </Link>
          <a href={`mailto:${siteConfig.contactEmail}`} className="hover:text-foreground">
            Contacto
          </a>
        </nav>
      </footer>
    </>
  );
}
