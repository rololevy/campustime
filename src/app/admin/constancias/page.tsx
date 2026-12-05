import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { Suspense } from "react";

import { DOCUMENT_LINK_MINUTES, DOCUMENT_STATUSES, DOCUMENT_TYPES, formatFileSize, type DocumentStatus } from "@/lib/documents";
import { ROLE_LABELS } from "@/lib/validation/waitlist";
import { requireStaff } from "@/server/admin";
import { listDocumentRequests, sweepDocumentFiles } from "@/server/documents";

import { DocumentDecision } from "../_components/decision-forms";

export const metadata: Metadata = { title: "Constancias" };

const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });

const TABS: { key: string; status: DocumentStatus; label: string; empty: string }[] = [
  { key: "pendientes", status: "pending", label: "Por revisar", empty: "No hay constancias por revisar." },
  { key: "aprobadas", status: "approved", label: "Aprobadas", empty: "Todavía no se aprobó ninguna." },
  { key: "rechazadas", status: "rejected", label: "Rechazadas", empty: "Todavía no se rechazó ninguna." },
  { key: "vencidas", status: "expired", label: "Vencidas", empty: "No venció ninguna sin revisar." },
];

export default function DocumentsPage({ searchParams }: PageProps<"/admin/constancias">) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Constancias</h1>
        <p className="mt-1 text-sm text-muted">
          Acreditación de quien no tiene email institucional. Al aprobar, la persona queda acreditada y recibe el bono de bienvenida. Al
          decidir, le avisamos por mail y el archivo se borra.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Documents searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Documents({ searchParams }: { searchParams: PageProps<"/admin/constancias">["searchParams"] }) {
  await requireStaff("/admin/constancias", true);
  after(() => sweepDocumentFiles());
  const params = await searchParams;
  const tab = TABS.find((t) => t.key === params.estado) ?? TABS[0];
  const items = await listDocumentRequests(tab.status);
  const reviewed = params.revisada === "aprobada" || params.revisada === "rechazada" ? params.revisada : null;

  return (
    <div className="space-y-4">
      {reviewed ? (
        <p role="status" className="rounded-2xl bg-primary-soft px-5 py-4 text-sm">
          {reviewed === "aprobada"
            ? "Aprobaste la constancia: la persona quedó acreditada. Le avisamos por mail y borramos el archivo."
            : "Rechazaste la constancia. Le mandamos tu mensaje por mail y borramos el archivo."}
        </p>
      ) : null}

      <nav aria-label="Estado" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "pendientes" ? "/admin/constancias" : `/admin/constancias?estado=${t.key}`}
            aria-current={t.key === tab.key ? "page" : undefined}
            className="rounded-full border border-border px-4 py-1.5 text-sm font-medium hover:bg-surface aria-[current=page]:border-primary aria-[current=page]:bg-primary-soft"
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-muted">{tab.empty}</p>
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <li key={item.id} className="space-y-3 rounded-2xl border border-border p-5">
              <div>
                <h2 className="font-semibold">{item.display_name}</h2>
                <p className="text-sm text-muted">
                  {item.role_type ? `${ROLE_LABELS[item.role_type]} · ` : ""}
                  {item.institution}
                  {item.campus ? ` – ${item.campus}` : ""} · {date.format(new Date(item.created_at))}
                  {item.earlier_requests > 0 ? ` · ${item.earlier_requests} ${item.earlier_requests === 1 ? "pedido anterior" : "pedidos anteriores"}` : ""}
                </p>
              </div>

              {item.status === "pending" ? (
                <>
                  {item.file_url ? (
                    <p className="text-sm">
                      <a
                        href={item.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-primary underline underline-offset-2"
                      >
                        Ver la constancia ({DOCUMENT_TYPES[item.file_type]}, {formatFileSize(item.file_size)})
                      </a>{" "}
                      <span className="text-muted">· el link dura {DOCUMENT_LINK_MINUTES} minutos; si venció, recargá la página.</span>
                    </p>
                  ) : (
                    <p className="text-sm text-danger">No encontramos el archivo. Rechazala y pedile que la mande de nuevo.</p>
                  )}
                  <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted">
                    <li>
                      Que el nombre coincida con <strong className="text-foreground">{item.display_name}</strong>.
                    </li>
                    <li>
                      Que sea de <strong className="text-foreground">{item.institution}</strong>
                      {item.campus ? ` (${item.campus})` : ""}.
                    </li>
                    <li>Que sea reciente: de este año o del cuatrimestre anterior.</li>
                    <li>No la descargues ni la guardes: se borra al decidir.</li>
                  </ul>
                  <DocumentDecision id={item.id} name={item.display_name} />
                </>
              ) : (
                <p className="text-sm">
                  <span className="font-medium">{DOCUMENT_STATUSES[item.status]}</span>
                  {item.reviewed_at ? ` el ${date.format(new Date(item.reviewed_at))}` : ""}
                  {item.note ? <span className="text-muted"> · “{item.note}”</span> : null}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
