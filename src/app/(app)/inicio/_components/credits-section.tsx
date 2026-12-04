import Link from "next/link";

import { formatCredits, movementLabel } from "@/lib/credits";
import type { CreditSummary, Movement } from "@/server/credits";

const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });

export function CreditsSection({ summary, movements }: { summary: CreditSummary; movements: Movement[] }) {
  return (
    <div className="space-y-4">
      <div>
        <p className="text-3xl font-semibold tracking-tight tabular-nums">{formatCredits(summary.available)}</p>
        <p className="mt-1 text-sm text-muted">
          disponibles · 1 crédito = 1 hora de clase
          {summary.held > 0 ? ` · ${formatCredits(summary.held)} reservados para sesiones que pediste` : ""}
        </p>
      </div>

      {movements.length > 0 ? (
        <details className="group rounded-xl border border-border">
          <summary className="cursor-pointer list-none px-4 py-2.5 text-sm font-medium marker:hidden hover:bg-surface">
            <span className="inline-block transition-transform group-open:rotate-90" aria-hidden="true">
              ›
            </span>{" "}
            Movimientos recientes
          </summary>
          <ul className="divide-y divide-border border-t border-border">
            {movements.map((movement) => (
              <li key={movement.id} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm">
                <span>
                  {movementLabel(movement.kind, movement.incoming)}
                  {(movement.kind === "donation" || movement.kind === "adjustment") && movement.memo ? (
                    <span className="text-muted"> · “{movement.memo}”</span>
                  ) : null}
                  <span className="block text-xs text-muted">{date.format(new Date(movement.createdAt))}</span>
                </span>
                <span className={`shrink-0 font-medium tabular-nums ${movement.incoming ? "text-success" : ""}`}>
                  {movement.incoming ? "+" : "−"}
                  {formatCredits(movement.minutes)}
                </span>
              </li>
            ))}
          </ul>
          <Link href="/historial?ver=movimientos" className="block border-t border-border px-4 py-2.5 text-sm font-medium text-primary hover:underline">
            Ver todos los movimientos →
          </Link>
        </details>
      ) : null}
    </div>
  );
}
