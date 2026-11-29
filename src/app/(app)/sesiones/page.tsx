import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { canStillReview } from "@/lib/reviews";
import { sessionStage, STAGE_GROUP, type Group } from "@/lib/sessions";
import { getCurrentUser } from "@/server/auth";
import { conversationsByPerson } from "@/server/chat";
import { requestTime } from "@/server/clock";
import { myRatingsBySession } from "@/server/reviews";
import { listMySessions } from "@/server/sessions";

import { SessionCard } from "./_components/session-card";

export const metadata: Metadata = {
  title: "Tus sesiones",
  robots: { index: false },
};

type PageGroup = Group | "rate";

const GROUPS: { group: PageGroup; title: string }[] = [
  { group: "action", title: "Necesitan tu respuesta" },
  { group: "rate", title: "Para calificar" },
  { group: "upcoming", title: "Próximas" },
  { group: "review", title: "En revisión" },
  { group: "past", title: "Historial" },
];

const linkClass = "font-medium text-primary underline-offset-4 hover:underline";
const PAST_SHOWN = 10;

export default function SessionsPage({ searchParams }: PageProps<"/sesiones">) {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Tus sesiones</h1>
        <p className="mt-2 text-muted">Las clases que pediste y las que te pidieron. Todas son virtuales.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Sessions searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Sessions({ searchParams }: { searchParams: PageProps<"/sesiones">["searchParams"] }) {
  const user = await getCurrentUser();
  if (!user) redirect("/ingresar?next=/sesiones");

  const [sessions, { pedida }, now, chats, ratings] = await Promise.all([
    listMySessions(user.id),
    searchParams,
    requestTime(),
    conversationsByPerson(),
    myRatingsBySession(),
  ]);
  const items = sessions.map((session) => {
    const stage = sessionStage(session, now);
    const canRate = session.status === "completed" && !ratings.has(session.id) && canStillReview(session.completedAt, now);
    return { session, stage, canRate, group: (canRate ? "rate" : STAGE_GROUP[stage]) as PageGroup };
  });
  const pastCount = items.filter((item) => item.group === "past").length;

  const byGroup = (group: PageGroup) => {
    const list = items.filter((item) => item.group === group);
    // Lo pendiente y lo próximo, del más cercano al más lejano; el historial, del más reciente.
    return group === "past" ? list.slice(0, PAST_SHOWN) : list.toSorted((a, b) => a.session.startsAt.localeCompare(b.session.startsAt));
  };

  return (
    <div className="space-y-8">
      {pedida ? (
        <p role="status" className="rounded-2xl bg-primary-soft px-5 py-4">
          ¡Pedido enviado! Le avisamos por mail. Los créditos quedan reservados hasta que responda.
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-muted">
          Todavía no tenés sesiones.{" "}
          <Link href="/buscar" className={linkClass}>
            Buscá quién te enseñe
          </Link>{" "}
          o cargá en tu{" "}
          <Link href="/inicio" className={linkClass}>
            inicio
          </Link>{" "}
          qué podés enseñar y cuándo.
        </p>
      ) : (
        GROUPS.map(({ group, title }) => {
          const list = byGroup(group);
          if (list.length === 0) return null;
          return (
            <section key={group} aria-labelledby={`grupo-${group}`} className="space-y-4">
              <h2 id={`grupo-${group}`} className="text-xl font-semibold">
                {title} <span className="text-base font-normal text-muted">({group === "past" ? pastCount : list.length})</span>
              </h2>
              <ul className="space-y-4">
                {list.map(({ session, stage, canRate }) => (
                  <SessionCard
                    key={session.id}
                    session={session}
                    stage={stage}
                    conversationId={chats.get(session.otherId)}
                    myRating={ratings.get(session.id)}
                    canRate={canRate}
                  />
                ))}
              </ul>
              {group === "past" ? (
                <Link href="/historial" className={`inline-block text-sm ${linkClass}`}>
                  Ver el historial completo →
                </Link>
              ) : null}
            </section>
          );
        })
      )}
    </div>
  );
}

