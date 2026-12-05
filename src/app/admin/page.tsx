import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { Suspense } from "react";

import { formatCredits } from "@/lib/credits";
import { getOverview, requireStaff } from "@/server/admin";
import { sweepDocumentFiles } from "@/server/documents";

import { SentryTest } from "./_components/decision-forms";

export const metadata: Metadata = { title: "Resumen" };

const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

export default function AdminHome() {
  return (
    <Suspense fallback={<p className="text-muted">Cargando…</p>}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  const { role } = await requireStaff("/admin");
  // Borra los archivos de constancias ya revisadas, canceladas o vencidas que hayan quedado.
  if (role === "admin") after(() => sweepDocumentFiles());
  const m = await getOverview();
  if (!m) return <p className="text-muted">No pudimos cargar las métricas.</p>;

  const pending = [
    { label: "Reportes abiertos", value: m.reports_open, href: "/admin/reportes" },
    { label: "Disputas abiertas", value: m.disputes_open, href: "/admin/disputas" },
    { label: "Comentarios nuevos", value: m.feedback_new, href: "/admin/comentarios" },
    ...(role === "admin"
      ? [
          { label: "Dominios por revisar", value: m.domains_pending, href: "/admin/dominios" },
          { label: "Constancias por revisar", value: m.documents_pending, href: "/admin/constancias" },
        ]
      : []),
  ];
  const groups = [
    {
      title: "Personas",
      items: [
        ["Registradas", m.people],
        ["Acreditadas", m.accredited],
        ["Enseñan algo", m.teachers],
        ["Suspendidas", m.suspended],
        ["En la lista de espera", m.waitlist],
      ],
    },
    {
      title: "Clases",
      items: [
        ["Pedidas o confirmadas", m.sessions_open],
        ["Completadas", m.sessions_completed],
        ["Completadas (30 días)", m.sessions_completed_30d],
        ["Horas enseñadas", number.format(Number(m.hours_taught))],
        ["Mensajes (7 días)", m.messages_7d],
      ],
    },
    {
      title: "Créditos",
      items: [
        ["En cuentas de personas", formatCredits(Number(m.credits_in_users))],
        ["Fondo solidario", formatCredits(Number(m.community_fund))],
      ],
    },
  ] as const;

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">Resumen</h1>

      <section aria-labelledby="pendientes" className="space-y-3">
        <h2 id="pendientes" className="font-semibold">
          Pendientes
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {pending.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`rounded-2xl border p-4 hover:bg-surface ${Number(item.value) > 0 ? "border-primary bg-primary-soft" : "border-border"}`}
            >
              <span className="block text-sm text-muted">{item.label}</span>
              <span className="mt-1 block text-3xl font-semibold tabular-nums">{item.value}</span>
            </Link>
          ))}
        </div>
      </section>

      {groups.map((group) => (
        <section key={group.title} aria-labelledby={`g-${group.title}`} className="space-y-3">
          <h2 id={`g-${group.title}`} className="font-semibold">
            {group.title}
          </h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {group.items.map(([label, value]) => (
              <div key={label} className="rounded-2xl border border-border p-4">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}

      <section aria-labelledby="monitoreo" className="space-y-3">
        <h2 id="monitoreo" className="font-semibold">
          Monitoreo de errores
        </h2>
        <p className="text-sm text-muted">Manda un error de prueba a Sentry para comprobar que los avisos llegan, desde el servidor y desde el navegador.</p>
        <SentryTest />
      </section>
    </div>
  );
}
