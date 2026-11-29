import Link from "next/link";

import { displayNameOrFallback, matchReasons, memberSubtitle, skillLabel, type TeacherMatch } from "@/lib/matching";
import { ratingSummary } from "@/lib/reviews";

const TONE_ICON = { positive: "✓", neutral: "·", warning: "○" } as const;

/** `skillId`: la habilidad buscada, para preseleccionarla al pedir la clase. */
export function MatchCard({ match, skillId }: { match: TeacherMatch; skillId?: string }) {
  const name = displayNameOrFallback(match.displayName);
  const href = skillId ? `/personas/${match.userId}?habilidad=${skillId}` : `/personas/${match.userId}`;
  const subtitle = memberSubtitle(match);
  return (
    <li className="rounded-2xl border border-border p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">
            <Link
              href={href}
              className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {name}
            </Link>
          </h3>
          {subtitle ? <p className="text-sm text-muted">{subtitle}</p> : null}
          {ratingSummary(match.rating, match.reviews) ? (
            <p className="text-sm font-medium">{ratingSummary(match.rating, match.reviews)}</p>
          ) : null}
        </div>
        <Link
          href={href}
          aria-label={`Ver el perfil de ${name}`}
          className="inline-flex h-9 items-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Ver perfil
        </Link>
      </div>

      <p className="mt-3 text-sm">
        <span className="text-muted">Enseña: </span>
        {match.skills.map(skillLabel).join(", ")}
      </p>

      <ul className="mt-3 space-y-1 text-sm">
        {matchReasons(match).map((reason) => (
          <li key={reason.text} className="flex gap-2">
            <span aria-hidden="true" className={reason.tone === "positive" ? "text-success" : "text-muted"}>
              {TONE_ICON[reason.tone]}
            </span>
            <span className={reason.tone === "positive" ? "" : "text-muted"}>{reason.text}</span>
          </li>
        ))}
      </ul>
    </li>
  );
}
