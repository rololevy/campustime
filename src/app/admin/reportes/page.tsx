import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CONTEXT_LABELS, REASON_LABELS } from "@/lib/moderation";
import { listReports, listSuspended, requireStaff, type ReportStatus } from "@/server/admin";

import { LiftSuspension, ReportDecision } from "../_components/decision-forms";

export const metadata: Metadata = { title: "Reportes" };

const STATUSES: { key: ReportStatus; label: string }[] = [
  { key: "open", label: "Abiertos" },
  { key: "resolved", label: "Resueltos" },
  { key: "dismissed", label: "Descartados" },
];
const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });

export default function ReportsPage({ searchParams }: PageProps<"/admin/reportes">) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Reportes</h1>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Reports searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Reports({ searchParams }: { searchParams: PageProps<"/admin/reportes">["searchParams"] }) {
  await requireStaff("/admin/reportes");
  const { estado } = await searchParams;
  const status: ReportStatus = STATUSES.some((s) => s.key === estado) ? (estado as ReportStatus) : "open";
  const [reports, suspended] = await Promise.all([listReports(status), listSuspended()]);

  return (
    <div className="space-y-8">
      <nav aria-label="Estado" className="flex flex-wrap gap-2">
        {STATUSES.map((s) => (
          <Link
            key={s.key}
            href={s.key === "open" ? "/admin/reportes" : `/admin/reportes?estado=${s.key}`}
            aria-current={status === s.key ? "page" : undefined}
            className="rounded-full border border-border px-3.5 py-1.5 text-sm font-medium text-muted hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:bg-primary-soft aria-[current=page]:text-foreground"
          >
            {s.label}
          </Link>
        ))}
      </nav>

      {reports.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-muted">No hay reportes {status === "open" ? "abiertos" : "acá"}.</p>
      ) : (
        <ul className="space-y-4">
          {reports.map((report) => (
            <li key={report.id} className="space-y-3 rounded-2xl border border-border p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-semibold">
                  {REASON_LABELS[report.reason]}{" "}
                  <span className="font-normal text-muted">· desde un {CONTEXT_LABELS[report.context]}</span>
                </h2>
                <span className="text-xs text-muted">{date.format(new Date(report.created_at))}</span>
              </div>
              <p className="text-sm">
                <span className="text-muted">Reportó:</span> {report.reporter_name || "(cuenta borrada)"} ·{" "}
                <span className="text-muted">Reportada:</span>{" "}
                {report.reported_id ? (
                  <Link href={`/personas/${report.reported_id}`} className="font-medium underline-offset-4 hover:underline">
                    {report.reported_name || "Persona sin nombre"}
                  </Link>
                ) : (
                  "(cuenta borrada)"
                )}{" "}
                {report.reported_suspended ? <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold text-danger">Suspendida</span> : null}
                {report.reports_against > 1 ? <span className="text-muted"> · {report.reports_against} reportes en total contra esta persona</span> : null}
              </p>
              {report.details ? <p className="text-sm whitespace-pre-line">“{report.details}”</p> : null}
              {report.content_snapshot ? (
                <blockquote className="rounded-xl bg-surface px-4 py-3 text-sm whitespace-pre-line">
                  <span className="mb-1 block text-xs font-medium text-muted">Contenido reportado (copia guardada)</span>
                  {report.content_snapshot}
                </blockquote>
              ) : null}
              {report.status === "open" ? (
                <ReportDecision reportId={report.id} reportedName={report.reported_name || "esta persona"} alreadySuspended={report.reported_suspended} />
              ) : (
                <p className="text-sm text-muted">
                  {report.status === "resolved" ? "Resuelto" : "Descartado"}
                  {report.resolved_at ? ` el ${date.format(new Date(report.resolved_at))}` : ""}
                  {report.resolution_note ? ` · “${report.resolution_note}”` : ""}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      <section aria-labelledby="suspendidas" className="space-y-3">
        <h2 id="suspendidas" className="font-semibold">
          Cuentas suspendidas ({suspended.length})
        </h2>
        {suspended.length === 0 ? (
          <p className="text-sm text-muted">No hay cuentas suspendidas.</p>
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {suspended.map((person) => (
              <li key={person.user_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>
                  {person.display_name || "Persona sin nombre"}
                  <span className="block text-xs text-muted">Desde el {date.format(new Date(person.suspended_at))}</span>
                </span>
                <LiftSuspension userId={person.user_id} name={person.display_name || "esta persona"} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
