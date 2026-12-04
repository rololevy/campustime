import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { formatCredits, movementLabel } from "@/lib/credits";
import { findPeople, getCreditAccount, requireStaff } from "@/server/admin";

import { CreditAdjustment } from "../_components/decision-forms";

export const metadata: Metadata = { title: "Créditos" };

const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });
const field =
  "block w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function CreditsPage({ searchParams }: PageProps<"/admin/creditos">) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Ajustar créditos</h1>
        <p className="mt-1 text-sm text-muted">
          Para corregir errores: sumar o quitar créditos con un motivo. Es un movimiento más del libro de créditos, la persona lo ve en su historial con el
          motivo, le avisamos por mail y queda en el registro. No podés ajustar tu propia cuenta.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Credits searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Credits({ searchParams }: { searchParams: PageProps<"/admin/creditos">["searchParams"] }) {
  const { userId: me } = await requireStaff("/admin/creditos", true);
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const selectedId = typeof params.persona === "string" && uuid.test(params.persona) ? params.persona : null;
  const [results, selected] = await Promise.all([query.length >= 2 ? findPeople(query) : Promise.resolve([]), selectedId ? getCreditAccount(selectedId) : null]);

  return (
    <div className="space-y-8">
      <form role="search" action="/admin/creditos" className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor="buscar-persona" className="block text-sm font-medium">
            Buscar por nombre o por email exacto
          </label>
          <input id="buscar-persona" name="q" defaultValue={query} minLength={2} maxLength={120} required className={field} />
        </div>
        <button
          type="submit"
          className="inline-flex h-9 items-center justify-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Buscar
        </button>
      </form>

      {query.length >= 2 ? (
        <section aria-labelledby="resultados" className="space-y-3">
          <h2 id="resultados" className="font-semibold">
            Resultados
          </h2>
          {results.length === 0 ? (
            <p className="text-sm text-muted">No encontramos a nadie. Por email hay que escribirlo completo (el de ingreso o el institucional).</p>
          ) : (
            <ul className="divide-y divide-border rounded-2xl border border-border">
              {results.map((person) => (
                <li key={person.user_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span>
                    <span className="font-medium">{person.display_name}</span>
                    <span className="block text-xs text-muted">
                      {person.institutions ?? "Sin acreditar"} · desde el {date.format(new Date(person.created_at))} · saldo{" "}
                      {formatCredits(person.balance_minutes)}
                    </span>
                  </span>
                  {person.user_id === me ? (
                    <span className="text-xs text-muted">Sos vos</span>
                  ) : (
                    <Link
                      href={`/admin/creditos?q=${encodeURIComponent(query)}&persona=${person.user_id}`}
                      aria-label={`Elegir a ${person.display_name}`}
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
                      Elegir
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {selectedId && !selected ? <p className="text-sm text-muted">No encontramos esa cuenta.</p> : null}
      {selected && selected.user_id !== me ? (
        <section aria-labelledby="cuenta" className="space-y-4 rounded-2xl border border-border p-5">
          <div>
            <h2 id="cuenta" className="font-semibold">
              {selected.display_name}
              {selected.suspended ? <span className="ml-2 text-sm font-normal text-danger">(suspendida)</span> : null}
            </h2>
            <dl className="mt-2 grid grid-cols-3 gap-3 text-sm">
              {(
                [
                  ["Saldo", selected.balance_minutes],
                  ["Reservado", selected.held_minutes],
                  ["Disponible", selected.balance_minutes - selected.held_minutes],
                ] as const
              ).map(([label, minutes]) => (
                <div key={label} className="rounded-xl bg-surface p-3">
                  <dt className="text-muted">{label}</dt>
                  <dd className="font-semibold tabular-nums">{formatCredits(minutes)}</dd>
                </div>
              ))}
            </dl>
          </div>

          <CreditAdjustment
            key={selected.user_id}
            userId={selected.user_id}
            name={selected.display_name}
            availableMinutes={selected.balance_minutes - selected.held_minutes}
          />

          {selected.movements.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-sm font-medium">Últimos movimientos</h3>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {selected.movements.map((movement, index) => (
                  <li key={`${movement.created_at}-${index}`} className="flex items-baseline justify-between gap-4 px-3 py-2 text-sm">
                    <span>
                      {movementLabel(movement.kind, movement.incoming)}
                      {movement.memo ? <span className="text-muted"> · “{movement.memo}”</span> : null}
                      <span className="block text-xs text-muted">{date.format(new Date(movement.created_at))}</span>
                    </span>
                    <span className={`shrink-0 font-medium tabular-nums ${movement.incoming ? "text-success" : ""}`}>
                      {movement.incoming ? "+" : "−"}
                      {formatCredits(movement.minutes)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
