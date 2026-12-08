import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { Suspense } from "react";

import { formatCredits } from "@/lib/credits";
import { FREE_PLAN, formatBytes, supabaseProjectRef, usageLevel, usagePercent, type UsageLevel } from "@/lib/usage";
import { getOverview, getUsage, requireStaff, type Usage } from "@/server/admin";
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

      <UsageSection />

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

const LEVEL_STYLES: Record<UsageLevel, { bar: string; note: string }> = {
  ok: { bar: "bg-primary", note: "" },
  warn: { bar: "bg-star", note: "Cerca del límite: según el plan, es momento de pasar a Supabase Pro." },
  over: { bar: "bg-danger", note: "Superado: pasá a Supabase Pro." },
};

function Quota({ label, value, shown, limit, limitLabel, level }: { label: string; value: number; shown: string; limit: number; limitLabel: string; level: UsageLevel }) {
  const percent = usagePercent(value, limit);
  return (
    <div className="space-y-2 rounded-2xl border border-border p-4">
      <div className="flex items-baseline justify-between gap-3">
        <dt className="text-sm text-muted">{label}</dt>
        <dd className="text-sm tabular-nums">
          <strong className="text-base font-semibold">{shown}</strong> de {limitLabel} ({percent} %)
        </dd>
      </div>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-surface">
        <div className={`h-full rounded-full ${LEVEL_STYLES[level].bar}`} style={{ width: `${Math.max(percent, 1)}%` }} />
      </div>
      {LEVEL_STYLES[level].note ? <p className="text-sm font-medium">{LEVEL_STYLES[level].note}</p> : null}
    </div>
  );
}

/** Uso del plan gratuito (lo que se puede medir desde la base) y dónde mirar el resto. */
async function UsageSection() {
  const usage: Usage | null = await getUsage();
  if (!usage) return null;
  const ref = supabaseProjectRef(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL);
  return (
    <section aria-labelledby="cupos" className="space-y-3">
      <h2 id="cupos" className="font-semibold">
        Uso del plan gratuito
      </h2>
      <dl className="grid gap-3 sm:grid-cols-2">
        <Quota
          label="Base de datos"
          value={usage.database_bytes}
          shown={formatBytes(usage.database_bytes)}
          limit={FREE_PLAN.database.limit}
          limitLabel="500 MB"
          level={usageLevel(usage.database_bytes, FREE_PLAN.database)}
        />
        {usage.storage_bytes !== null ? (
          <Quota
            label="Archivos (constancias en revisión)"
            value={usage.storage_bytes}
            shown={formatBytes(usage.storage_bytes)}
            limit={FREE_PLAN.storage.limit}
            limitLabel="1 GB"
            level={usageLevel(usage.storage_bytes, FREE_PLAN.storage)}
          />
        ) : null}
        {usage.active_30d !== null ? (
          <Quota
            label="Personas que entraron en 30 días"
            value={usage.active_30d}
            shown={number.format(usage.active_30d)}
            limit={FREE_PLAN.active.limit}
            limitLabel="50.000"
            level={usageLevel(usage.active_30d, FREE_PLAN.active)}
          />
        ) : null}
        {usage.sign_ins_24h !== null ? (
          <div className="rounded-2xl border border-border p-4">
            <dt className="text-sm text-muted">Ingresos en las últimas 24 horas</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{usage.sign_ins_24h}</dd>
            <dd className="text-sm text-muted">Cada ingreso con código usa uno de los 300 emails diarios de Brevo (con Google, no).</dd>
          </div>
        ) : null}
      </dl>
      {usage.largest_tables.length > 0 ? (
        <p className="text-sm text-muted">
          Tablas más grandes:{" "}
          {usage.largest_tables.map((table) => `${table.name} (${formatBytes(table.bytes)})`).join(" · ")}.
        </p>
      ) : null}
      <p className="text-sm text-muted">
        No se miden acá: la transferencia (5 GB por mes), las conexiones en tiempo real (200 a la vez) y los emails de Brevo (300 por día).
        {ref ? (
          <>
            {" "}
            Mirá el{" "}
            <a href={`https://supabase.com/dashboard/project/${ref}/settings/billing/usage`} className="font-medium text-primary underline underline-offset-2" rel="noopener noreferrer" target="_blank">
              uso en Supabase
            </a>{" "}
            y las estadísticas de Brevo.
          </>
        ) : null}
      </p>
    </section>
  );
}
