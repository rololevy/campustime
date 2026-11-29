import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import * as z from "zod";

import { getCurrentUser } from "@/server/auth";
import { findTeachers, getSkillName } from "@/server/matching";

import { MatchCard } from "./_components/match-card";
import { SkillSearch } from "./_components/skill-search";

export const metadata: Metadata = {
  title: "Buscar",
  robots: { index: false },
};

const linkClass = "font-medium text-primary underline-offset-4 hover:underline";

export default function SearchPage({ searchParams }: PageProps<"/buscar">) {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Buscá quién te enseñe</h1>
        <p className="mt-2 text-muted">Las clases son virtuales, así que podés aprender con gente de cualquier universidad.</p>
      </div>
      <SkillSearch />
      <Suspense fallback={<p className="text-muted">Buscando…</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/buscar">["searchParams"] }) {
  const user = await getCurrentUser();
  if (!user) redirect("/ingresar?next=/buscar");

  const { habilidad } = await searchParams;
  const parsed = z.uuid().safeParse(habilidad);
  const skillId = parsed.success ? parsed.data : null;
  const [result, skillName] = await Promise.all([findTeachers(skillId), skillId ? getSkillName(skillId) : null]);

  if (!result.ok) {
    return (
      <p className="rounded-2xl border border-border p-6 text-muted">
        {result.reason === "not_accredited" ? (
          <>
            Para ver a otras personas, primero acreditá que sos parte de una universidad.{" "}
            <Link href="/inicio" className={linkClass}>
              Acreditarme
            </Link>
          </>
        ) : (
          "No pudimos cargar los resultados. Probá de nuevo en un rato."
        )}
      </p>
    );
  }

  const searching = Boolean(skillId && skillName);
  const title = searching ? `Quién enseña ${skillName}` : "Sugerencias para vos";

  return (
    <section aria-labelledby="resultados" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="resultados" className="text-xl font-semibold">
          {title}
        </h2>
        {searching ? (
          <Link href="/buscar" className={`text-sm ${linkClass}`}>
            Ver mis sugerencias
          </Link>
        ) : null}
      </div>

      {result.matches.length > 0 ? (
        <>
          {!searching ? (
            <p className="text-sm text-muted">Según lo que marcaste en “Quiero aprender”, ordenado por afinidad.</p>
          ) : null}
          <ul className="space-y-4">
            {result.matches.map((match) => (
              <MatchCard key={match.userId} match={match} skillId={searching ? (skillId ?? undefined) : undefined} />
            ))}
          </ul>
        </>
      ) : (
        <p className="rounded-2xl border border-dashed border-border p-6 text-muted">
          {searching ? (
            <>
              Todavía nadie enseña {skillName}. Sumala a “Quiero aprender” en tu{" "}
              <Link href="/inicio" className={linkClass}>
                inicio
              </Link>
              : cuando alguien la ofrezca, va a aparecer en tus sugerencias.
            </>
          ) : (
            <>
              Todavía no tenemos sugerencias. Agregá lo que querés aprender en tu{" "}
              <Link href="/inicio" className={linkClass}>
                inicio
              </Link>{" "}
              o buscá una habilidad acá arriba.
            </>
          )}
        </p>
      )}
    </section>
  );
}
