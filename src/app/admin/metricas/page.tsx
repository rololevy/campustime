import type { Metadata } from "next";
import { Suspense } from "react";

import { betaGoals, weekLabel, type GoalStatus } from "@/lib/beta-metrics";
import { getBetaMetrics, requireStaff } from "@/server/admin";

export const metadata: Metadata = { title: "Métricas" };

const STATUS: Record<GoalStatus, { label: string; className: string }> = {
  met: { label: "Se cumple", className: "bg-success/10 text-success" },
  behind: { label: "Todavía no", className: "bg-danger/10 text-danger" },
  no_data: { label: "Pocos datos", className: "bg-surface-strong text-muted" },
};

export default function MetricsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Métricas de la beta</h1>
        <p className="mt-1 text-sm text-muted">
          Los objetivos del plan para saber si la beta funciona. Solo cuentan las personas acreditadas y no suspendidas.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Metrics />
      </Suspense>
    </div>
  );
}

const cell = "px-4 py-2 text-right tabular-nums";
const hours = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const head = "px-4 py-2 text-right font-medium";

async function Metrics() {
  await requireStaff("/admin/metricas");
  const m = await getBetaMetrics();
  if (!m) return <p className="text-muted">No pudimos cargar las métricas.</p>;
  const goals = betaGoals(m);

  return (
    <div className="space-y-8">
      <section aria-labelledby="objetivos" className="space-y-3">
        <h2 id="objetivos" className="font-semibold">
          Objetivos
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {goals.map((goal) => (
            <li key={goal.key} className="space-y-2 rounded-2xl border border-border p-5">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-medium">{goal.title}</h3>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS[goal.status].className}`}>
                  {STATUS[goal.status].label}
                </span>
              </div>
              <p className="text-3xl font-semibold tabular-nums">{goal.value}</p>
              <p className="text-sm text-muted">{goal.detail}</p>
              <p className="text-sm font-medium">{goal.target}</p>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted">
          Con menos de 5 casos se muestra el número pero no se evalúa. “Una clase en los primeros 30 días” cuenta clases dadas o recibidas.
        </p>
      </section>

      <section aria-labelledby="semanas" className="space-y-3">
        <h2 id="semanas" className="font-semibold">
          Semana a semana
        </h2>
        <div role="region" aria-labelledby="semanas" tabIndex={0} className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">
                  Semana del
                </th>
                <th scope="col" className={head}>
                  Nuevas acreditadas
                </th>
                <th scope="col" className={head}>
                  Clases pedidas
                </th>
                <th scope="col" className={head}>
                  Completadas
                </th>
                <th scope="col" className={head}>
                  Horas enseñadas
                </th>
                <th scope="col" className={head}>
                  Mensajes
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {m.weekly.map((week) => (
                <tr key={week.week_start}>
                  <th scope="row" className="px-4 py-2 font-normal">
                    {weekLabel(week.week_start)}
                  </th>
                  <td className={cell}>{week.accredited}</td>
                  <td className={cell}>{week.requested}</td>
                  <td className={cell}>{week.completed}</td>
                  <td className={cell}>{hours.format(week.minutes_taught / 60)}</td>
                  <td className={cell}>{week.messages}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="universidades" className="space-y-3">
        <h2 id="universidades" className="font-semibold">
          Por universidad
        </h2>
        {m.by_institution.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-6 text-muted">Todavía no hay personas acreditadas.</p>
        ) : (
          <div role="region" aria-labelledby="universidades" tabIndex={0} className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Universidad
                  </th>
                  <th scope="col" className={head}>
                    Acreditadas
                  </th>
                  <th scope="col" className={head}>
                    Con habilidades
                  </th>
                  <th scope="col" className={head}>
                    Enseñan
                  </th>
                  <th scope="col" className={head}>
                    Clases completadas
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {m.by_institution.map((row) => (
                  <tr key={row.name}>
                    <th scope="row" className="px-4 py-2 font-normal">
                      {row.name}
                    </th>
                    <td className={cell}>{row.accredited}</td>
                    <td className={cell}>{row.activated}</td>
                    <td className={cell}>{row.teachers}</td>
                    <td className={cell}>{row.completed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-sm text-muted">Una persona con varias universidades cuenta en cada una; una clase cuenta en la universidad de cada participante.</p>
      </section>
    </div>
  );
}
