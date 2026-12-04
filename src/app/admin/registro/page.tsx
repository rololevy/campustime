import type { Metadata } from "next";
import { Suspense } from "react";

import { actionLabel } from "@/lib/admin";
import { formatCredits } from "@/lib/credits";
import { listAudit, requireStaff } from "@/server/admin";

export const metadata: Metadata = { title: "Registro" };

const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });

export default function AuditPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Registro de acciones</h1>
        <p className="mt-1 text-sm text-muted">Todo lo que hace el equipo queda acá y no se puede editar ni borrar.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Audit />
      </Suspense>
    </div>
  );
}

function describe(details: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof details.domain === "string") parts.push(`@${details.domain}`);
  if (typeof details.activated === "number") parts.push(`${details.activated} acreditadas`);
  if (typeof details.sessions_cancelled === "number" && details.sessions_cancelled > 0) parts.push(`${details.sessions_cancelled} clases canceladas`);
  if (typeof details.role === "string") parts.push(details.role);
  if (typeof details.minutes === "number") parts.push(`${details.minutes > 0 ? "+" : "−"}${formatCredits(details.minutes)}`);
  if (typeof details.reason === "string") parts.push(`“${details.reason}”`);
  if (typeof details.count === "number") parts.push(`${details.count} ${details.count === 1 ? "invitación" : "invitaciones"}`);
  if (typeof details.note === "string") parts.push(`“${details.note}”`);
  return parts.join(" · ");
}

async function Audit() {
  await requireStaff("/admin/registro");
  const entries = await listAudit();
  if (entries.length === 0) return <p className="rounded-2xl border border-dashed border-border p-6 text-muted">Todavía no hay acciones.</p>;

  return (
    <ul className="divide-y divide-border rounded-2xl border border-border">
      {entries.map((entry) => (
        <li key={entry.id} className="space-y-0.5 px-4 py-3 text-sm">
          <p>
            <span className="font-medium">{entry.actor_name || "Alguien"}</span> · {actionLabel(entry.action)}
          </p>
          <p className="text-xs text-muted">
            {date.format(new Date(entry.created_at))}
            {describe(entry.details) ? ` · ${describe(entry.details)}` : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}
