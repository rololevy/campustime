import type { Metadata } from "next";
import { Suspense } from "react";

import { listDomainRequests, listInstitutions, requireStaff } from "@/server/admin";

import { DomainDecision } from "../_components/decision-forms";

export const metadata: Metadata = { title: "Dominios" };

const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });

export default function DomainsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dominios de universidades</h1>
        <p className="mt-1 text-sm text-muted">
          Pedidos de “Sumá tu universidad”. Al aprobar un dominio, se acreditan solas las personas que ya habían verificado un email de ese dominio.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Domains />
      </Suspense>
    </div>
  );
}

async function Domains() {
  await requireStaff("/admin/dominios", true);
  const [requests, institutions] = await Promise.all([listDomainRequests(), listInstitutions()]);
  if (requests.length === 0) return <p className="rounded-2xl border border-dashed border-border p-6 text-muted">No hay dominios por revisar.</p>;

  return (
    <ul className="space-y-4">
      {requests.map((r) => (
        <li key={r.domain} className="space-y-3 rounded-2xl border border-border p-5">
          <div>
            <h2 className="font-mono font-semibold">@{r.domain}</h2>
            <p className="text-sm text-muted">
              {r.requests} {r.requests === 1 ? "pedido" : "pedidos"} desde el {date.format(new Date(r.first_requested_at))} ·{" "}
              {r.pending_people} {r.pending_people === 1 ? "persona espera" : "personas esperan"} la acreditación
            </p>
          </div>
          <p className="text-sm">
            <span className="text-muted">Dicen que es:</span> {r.university_names.join(" · ")}
            {r.campus_names.length > 0 ? <span className="text-muted"> (sede: {r.campus_names.join(", ")})</span> : null}
          </p>
          <DomainDecision domain={r.domain} institutions={institutions} />
        </li>
      ))}
    </ul>
  );
}
