import type { Metadata } from "next";
import { Suspense } from "react";

import { getWaitlistSummary, requireStaff } from "@/server/admin";

import { InviteWave } from "../_components/decision-forms";

export const metadata: Metadata = { title: "Lista de espera" };

export default function WaitlistPage({ searchParams }: PageProps<"/admin/lista-de-espera">) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Lista de espera</h1>
        <p className="mt-1 text-sm text-muted">
          Invitá a quienes se anotaron antes del lanzamiento: les llega un email para entrar. A quienes ya tienen cuenta no se les escribe. Si son más que el tope del día, el resto se invita al día siguiente, porque el cupo de emails es compartido con los códigos de ingreso.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Waitlist searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Waitlist({ searchParams }: { searchParams: PageProps<"/admin/lista-de-espera">["searchParams"] }) {
  await requireStaff("/admin/lista-de-espera", true);
  const [summary, params] = await Promise.all([getWaitlistSummary(), searchParams]);
  if (!summary) return <p className="text-muted">No pudimos cargar la lista de espera.</p>;

  const sent = typeof params.invitadas === "string" ? Number(params.invitadas) : null;
  const failed = Number(params.fallaron ?? 0);
  const max = Math.min(summary.remaining_today, summary.pending);
  const universities = summary.by_university
    .filter((u): u is typeof u & { institution_id: string } => u.institution_id !== null && u.pending > 0)
    .map((u) => ({ id: u.institution_id, name: u.university, pending: u.pending }));

  const stats = [
    ["Anotadas", summary.total],
    ["Por invitar", summary.pending],
    ["Ya invitadas", summary.invited],
    ["Ya tienen cuenta", summary.members],
    ["Cupo disponible hoy", `${summary.remaining_today} de ${summary.daily_limit}`],
  ] as const;

  return (
    <div className="space-y-8">
      {sent !== null ? (
        <p role="status" className="rounded-2xl bg-primary-soft px-5 py-4 text-sm">
          {sent === 1 ? "Salió 1 invitación." : `Salieron ${sent} invitaciones.`}
          {failed > 0 ? ` ${failed === 1 ? "1 no salió y volvió" : `${failed} no salieron y volvieron`} a quedar pendiente; quedó el error en Sentry.` : ""}
        </p>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-border p-4">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="tanda" className="space-y-3 rounded-2xl border border-border p-5">
        <h2 id="tanda" className="font-semibold">
          Mandar una tanda
        </h2>
        <p className="text-sm text-muted">
          El cupo de emails es compartido con los códigos de ingreso, por eso hay un tope de {summary.daily_limit} invitaciones cada 24 horas.
          Se invita por orden de inscripción.
        </p>
        {summary.pending === 0 ? (
          <p className="text-sm">No queda nadie por invitar.</p>
        ) : max === 0 ? (
          <p className="text-sm">Ya se usó el cupo de las últimas 24 horas. Probá más tarde.</p>
        ) : (
          // La clave cambia después de cada tanda: el formulario vuelve a empezar (sin la confirmación abierta).
          <InviteWave key={`${summary.invited}-${summary.pending}`} max={max} universities={universities} />
        )}
      </section>

      {summary.by_university.length > 0 ? (
        <section aria-labelledby="por-universidad" className="space-y-3">
          <h2 id="por-universidad" className="font-semibold">
            Por universidad
          </h2>
          <p className="text-sm text-muted">Si el dominio del email no está registrado, figura el nombre que escribió la persona.</p>
          <div role="region" aria-labelledby="por-universidad" tabIndex={0} className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface text-muted">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Universidad
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Anotadas
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Por invitar
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Invitadas
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Ya tienen cuenta
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {summary.by_university.map((u) => (
                  <tr key={`${u.institution_id ?? "sin"}-${u.university}`}>
                    <th scope="row" className="px-4 py-2 font-normal">
                      {u.university}
                      {u.institution_id ? null : <span className="text-muted"> (sin registrar)</span>}
                    </th>
                    <td className="px-4 py-2 text-right tabular-nums">{u.total}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{u.pending}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{u.invited}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{u.members}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
