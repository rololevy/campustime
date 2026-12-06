import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { formatCredits, movementLabel } from "@/lib/credits";
import { formatDuration, formatSessionWhen } from "@/lib/scheduling";
import { outcomeLabel, sessionStage } from "@/lib/sessions";
import { requireMember } from "@/server/auth";
import { requestTime } from "@/server/clock";
import { getMyCredits } from "@/server/credits";
import { myRatingsBySession } from "@/server/reviews";
import { listMySessions } from "@/server/sessions";

export const metadata: Metadata = {
  title: "Historial",
  robots: { index: false },
};

const VIEWS = [
  { key: "todas", label: "Todas las clases" },
  { key: "dadas", label: "Que diste" },
  { key: "recibidas", label: "Que recibiste" },
  { key: "movimientos", label: "Movimientos de créditos" },
] as const;
type View = (typeof VIEWS)[number]["key"];

const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });

export default function HistoryPage({ searchParams }: PageProps<"/historial">) {
  return (
    <div className="space-y-8">
      <div>
        <Link href="/sesiones" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
          ← Sesiones
        </Link>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Tu historial</h1>
        <p className="mt-2 text-muted">Las clases que diste y recibiste, y todos tus movimientos de créditos.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <History searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function History({ searchParams }: { searchParams: PageProps<"/historial">["searchParams"] }) {
  const user = await requireMember("/historial");

  const [{ ver }, sessions, credits, ratings, now] = await Promise.all([
    searchParams,
    listMySessions(user.id, 500),
    getMyCredits(user.id, 200),
    myRatingsBySession(),
    requestTime(),
  ]);
  const view: View = VIEWS.some((v) => v.key === ver) ? (ver as View) : "todas";

  const past = sessions.filter((session) => sessionStage(session, now) === "past");
  const completed = past.filter((session) => session.status === "completed");
  const given = completed.filter((session) => session.role === "teacher");
  const received = completed.filter((session) => session.role === "learner");
  const minutes = (list: typeof completed) => list.reduce((total, session) => total + session.durationMinutes, 0);
  const movements = credits?.movements ?? [];
  const sum = (kind: string, incoming: boolean) =>
    movements.filter((m) => m.kind === kind && m.incoming === incoming).reduce((total, m) => total + m.minutes, 0);

  const total = (list: typeof completed) => (minutes(list) > 0 ? `${formatDuration(minutes(list))} en total` : "—");
  const stats = [
    { label: "Clases que diste", value: String(given.length), detail: total(given) },
    { label: "Clases que recibiste", value: String(received.length), detail: total(received) },
    { label: "Créditos ganados enseñando", value: formatCredits(sum("session_payment", true)), detail: `usaste ${formatCredits(sum("session_payment", false))} aprendiendo` },
    { label: "Regalos recibidos", value: formatCredits(sum("donation", true)), detail: `regalaste ${formatCredits(sum("donation", false))}` },
  ];

  const shown = view === "dadas" ? past.filter((s) => s.role === "teacher") : view === "recibidas" ? past.filter((s) => s.role === "learner") : past;

  return (
    <div className="space-y-8">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-border p-4">
            <dt className="text-sm text-muted">{stat.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{stat.value}</dd>
            <dd className="text-sm text-muted">{stat.detail}</dd>
          </div>
        ))}
      </dl>

      {given.length > 0 ? (
        <section aria-labelledby="certificado" className="flex flex-col gap-4 rounded-2xl bg-primary-soft p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="certificado" className="font-semibold">
              Certificado de horas enseñadas
            </h2>
            <p className="mt-1 text-sm">
              Un PDF con tus {formatDuration(minutes(given))} enseñadas, por materia, para presentar donde quieras. Tiene un código para que
              cualquiera compruebe que es auténtico.
            </p>
          </div>
          {/* Un link común (no <Link>): es una descarga, no una página. */}
          <a
            href="/historial/certificado"
            download
            className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Descargar el certificado (PDF)
          </a>
        </section>
      ) : null}

      <nav aria-label="Qué mostrar" className="flex flex-wrap gap-2">
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={v.key === "todas" ? "/historial" : `/historial?ver=${v.key}`}
            aria-current={view === v.key ? "page" : undefined}
            className="rounded-full border border-border px-3.5 py-1.5 text-sm font-medium text-muted hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:bg-primary-soft aria-[current=page]:text-foreground"
          >
            {v.label}
          </Link>
        ))}
      </nav>

      {view === "movimientos" ? (
        movements.length === 0 ? (
          <p className="text-muted">Todavía no tenés movimientos. Al acreditarte recibís el bono de bienvenida.</p>
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {movements.map((movement) => (
              <li key={movement.id} className="flex items-baseline justify-between gap-4 px-4 py-3 text-sm">
                <span>
                  {movementLabel(movement.kind, movement.incoming)}
                  {(movement.kind === "donation" || movement.kind === "adjustment") && movement.memo ? <span className="text-muted"> · “{movement.memo}”</span> : null}
                  <span className="block text-xs text-muted">{date.format(new Date(movement.createdAt))}</span>
                </span>
                <span className={`shrink-0 font-medium tabular-nums ${movement.incoming ? "text-success" : ""}`}>
                  {movement.incoming ? "+" : "−"}
                  {formatCredits(movement.minutes)}
                </span>
              </li>
            ))}
          </ul>
        )
      ) : shown.length === 0 ? (
        <p className="text-muted">Todavía no hay clases terminadas acá.</p>
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {shown.map((session) => {
            const rating = ratings.get(session.id);
            return (
              <li key={session.id} className="space-y-0.5 px-4 py-3 text-sm">
                <p className="font-medium">
                  {session.skillName} · {session.role === "teacher" ? "enseñando a" : "aprendiendo con"}{" "}
                  <Link href={`/personas/${session.otherId}`} className="underline-offset-4 hover:underline">
                    {session.otherName}
                  </Link>
                </p>
                <p className="text-muted first-letter:uppercase">{formatSessionWhen(session.startsAt, session.durationMinutes)}</p>
                <p className="text-muted">
                  {outcomeLabel(session)}
                  {rating ? (
                    <>
                      {" · "}
                      <span className="text-star" aria-hidden="true">
                        {"★".repeat(rating)}
                      </span>
                      <span className="sr-only">tu calificación: {rating} de 5</span>
                    </>
                  ) : null}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
