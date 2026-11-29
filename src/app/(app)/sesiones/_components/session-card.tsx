import Link from "next/link";

import { formatCredits } from "@/lib/credits";
import { formatSessionWhen } from "@/lib/scheduling";
import { outcomeLabel, type SessionItem, type Stage } from "@/lib/sessions";

import { ReviewForm } from "./review-form";
import { SessionActions } from "./session-actions";

const BADGE: Record<Stage, { label: string; className: string }> = {
  respond: { label: "Te pidieron una clase", className: "bg-primary-soft text-foreground" },
  confirm: { label: "¿Se dio la clase?", className: "bg-primary-soft text-foreground" },
  waiting_response: { label: "Esperando respuesta", className: "bg-surface text-muted" },
  upcoming: { label: "Confirmada", className: "bg-surface text-success" },
  in_progress: { label: "En curso", className: "bg-surface text-success" },
  waiting_learner: { label: "Esperando confirmación", className: "bg-surface text-muted" },
  disputed: { label: "En revisión", className: "bg-surface text-danger" },
  past: { label: "Terminada", className: "bg-surface text-muted" },
};

function info(session: SessionItem, stage: Stage): string | null {
  const credits = formatCredits(session.durationMinutes);
  const other = session.otherName;
  switch (stage) {
    case "respond":
      return `Si aceptás y la clase se confirma, ganás ${credits}. Si no respondés en 48 horas, el pedido vence.`;
    case "waiting_response":
      return `Reservamos ${credits} de tu saldo. Si no responde en 48 horas, vuelven a tu cuenta.`;
    case "upcoming":
      return session.role === "learner" ? `Tenés ${credits} reservados para esta clase.` : null;
    case "confirm":
      if (session.role === "learner") {
        return session.teacherConfirmedAt
          ? `${other} confirmó que se dio. Si no respondés en 72 horas, la damos por hecha y recibe ${credits}.`
          : `Al confirmar, ${other} recibe ${credits}.`;
      }
      return `Cuando confirmes, ${other} tiene 72 horas para objetar. Si no lo hace, recibís ${credits}.`;
    case "waiting_learner":
      return `Confirmaste. Si ${other} no objeta en 72 horas, recibís ${credits}.`;
    case "disputed":
      return "Moderación lo está revisando y les va a escribir. Los créditos quedan reservados hasta que se resuelva.";
    case "past":
      return outcomeLabel(session);
    default:
      return null;
  }
}

const PAST_BADGE: Partial<Record<SessionItem["status"], string>> = {
  completed: "Completada",
  rejected: "Rechazada",
  cancelled: "Cancelada",
  expired: "Vencida",
  refunded: "Sin confirmar",
};

type Props = {
  session: SessionItem;
  stage: Stage;
  /** El chat con la otra persona, si existe. */
  conversationId?: string;
  /** Mi calificación de esta clase, si ya la di. */
  myRating?: number;
  /** Clase completada que todavía puedo calificar. */
  canRate?: boolean;
};

export function SessionCard({ session, stage, conversationId, myRating, canRate = false }: Props) {
  const badge =
    stage === "past"
      ? {
          label: PAST_BADGE[session.status] ?? "Terminada",
          className: session.status === "completed" ? "bg-surface text-success" : "bg-surface text-muted",
        }
      : BADGE[stage];
  const text = info(session, stage);
  const showLink = session.meetingUrl && (stage === "upcoming" || stage === "in_progress");
  return (
    <li className="space-y-3 rounded-2xl border border-border p-5">
      <div className="space-y-1">
        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}>{badge.label}</span>
        <h3 className="font-semibold">
          {session.role === "teacher" ? "Enseñás" : "Aprendés"} {session.skillName} {session.role === "teacher" ? "a" : "con"}{" "}
          <Link href={`/personas/${session.otherId}`} className="underline-offset-4 hover:underline">
            {session.otherName}
          </Link>
        </h3>
        <p className="text-sm text-muted first-letter:uppercase">{formatSessionWhen(session.startsAt, session.durationMinutes)}</p>
      </div>

      {session.note && stage !== "past" ? (
        <blockquote className="border-l-2 border-border pl-3 text-sm whitespace-pre-line text-muted">{session.note}</blockquote>
      ) : null}
      {stage === "disputed" && session.disputeReason ? (
        <p className="text-sm">
          <span className="text-muted">{session.disputedByMe ? "Contaste" : `${session.otherName} contó`}: </span>
          {session.disputeReason}
        </p>
      ) : null}
      {text ? <p className="text-sm text-muted">{text}</p> : null}

      {showLink ? (
        <a
          href={session.meetingUrl as string}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex h-10 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Entrar a la videollamada ↗
        </a>
      ) : null}

      {myRating ? (
        <p className="text-sm">
          <span className="text-muted">Tu calificación: </span>
          <span className="text-accent" aria-hidden="true">
            {"★".repeat(myRating)}
          </span>
          <span className="text-border" aria-hidden="true">
            {"★".repeat(5 - myRating)}
          </span>
          <span className="sr-only">{myRating} de 5 estrellas</span>
        </p>
      ) : null}
      {canRate ? <ReviewForm sessionId={session.id} otherName={session.otherName} /> : null}

      <SessionActions sessionId={session.id} stage={stage} otherName={session.otherName} />

      {conversationId && stage !== "past" ? (
        <Link href={`/mensajes/${conversationId}`} className="inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
          Escribile a {session.otherName}
        </Link>
      ) : null}
    </li>
  );
}
