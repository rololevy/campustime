"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const LABEL = "Comentarios sobre la beta";

/** Link a Comentarios que recuerda desde qué pantalla se abrió. */
export function FeedbackLink({ className }: { className?: string }) {
  return (
    <Suspense
      fallback={
        <Link href="/comentarios" className={className}>
          {LABEL}
        </Link>
      }
    >
      <LinkFromHere className={className} />
    </Suspense>
  );
}

function LinkFromHere({ className }: { className?: string }) {
  const pathname = usePathname();
  const href = pathname && pathname !== "/comentarios" ? `/comentarios?desde=${encodeURIComponent(pathname)}` : "/comentarios";
  return (
    <Link href={href} className={className}>
      {LABEL}
    </Link>
  );
}
