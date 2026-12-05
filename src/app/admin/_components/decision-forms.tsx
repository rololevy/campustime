"use client";

import * as Sentry from "@sentry/nextjs";
import { useActionState, useId, useState, useTransition } from "react";

import type { FeedbackStatus } from "@/lib/feedback";

import type { ActionState } from "../../(app)/inicio/actions";
import {
  adjustCreditsAction,
  domainDecisionAction,
  inviteWaitlistAction,
  resolveReportAction,
  reviewDocumentAction,
  sentryTestAction,
  setSuspensionAction,
  settleDisputeAction,
  updateFeedbackAction,
} from "../actions";

const idle: ActionState = { status: "idle" };

/**
 * Después de cada acción, React 19 resetea el formulario a sus valores
 * iniciales y los campos controlados (radios, selects) quedan mostrando algo
 * distinto del estado. Cambiar la clave del <form> lo vuelve a armar con el
 * estado actual. Además, los valores críticos viajan en campos ocultos tomados
 * del estado: lo que se manda es siempre lo que dice la confirmación.
 */
function useFormKey(state: ActionState): number {
  const [seen, setSeen] = useState(state);
  const [key, setKey] = useState(0);
  if (state !== seen) {
    setSeen(state);
    setKey((value) => value + 1);
  }
  return key;
}
const field =
  "block w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40";
const primary =
  "inline-flex h-9 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60";
const secondary =
  "inline-flex h-9 items-center justify-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60";
const danger =
  "inline-flex h-9 items-center justify-center rounded-full bg-danger px-4 text-sm font-semibold text-danger-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60";

function Feedback({ state }: { state: ActionState }) {
  if (state.status === "error") {
    return (
      <p role="alert" className="text-sm font-medium text-danger">
        {state.message}
      </p>
    );
  }
  if (state.status === "success" && state.message) {
    return (
      <p role="status" className="text-sm font-medium text-success">
        {state.message}
      </p>
    );
  }
  return null;
}

function NoteField({ placeholder }: { placeholder: string }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-muted">
        Nota interna (opcional; queda en el registro)
      </label>
      <input id={id} name="note" maxLength={1000} placeholder={placeholder} className={field} />
    </div>
  );
}

/** Descartar, resolver o resolver y suspender un reporte. */
export function ReportDecision({ reportId, reportedName, alreadySuspended }: { reportId: string; reportedName: string; alreadySuspended: boolean }) {
  const [state, action, pending] = useActionState(resolveReportAction, idle);
  const [confirmSuspend, setConfirmSuspend] = useState(false);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="reportId" value={reportId} />
      <NoteField placeholder="Por ejemplo: revisé el chat, hay insultos." />
      {confirmSuspend ? (
        <div className="space-y-2 rounded-xl border border-danger/40 p-3 text-sm">
          <p>
            ¿Suspender a {reportedName}? No va a poder usar CampusTime y se cancelan sus clases futuras pendientes. Le avisamos por mail.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" name="decision" value="suspend" disabled={pending} className={danger}>
              Sí, resolver y suspender
            </button>
            <button type="button" onClick={() => setConfirmSuspend(false)} className={secondary}>
              No
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="submit" name="decision" value="resolve" disabled={pending} className={primary}>
            Resolver
          </button>
          <button type="submit" name="decision" value="dismiss" disabled={pending} className={secondary}>
            Descartar
          </button>
          {!alreadySuspended ? (
            <button type="button" onClick={() => setConfirmSuspend(true)} className={secondary}>
              Resolver y suspender…
            </button>
          ) : null}
        </div>
      )}
      <Feedback state={state} />
    </form>
  );
}

/** Levantar una suspensión. */
export function LiftSuspension({ userId, name }: { userId: string; name: string }) {
  const [state, action, pending] = useActionState(setSuspensionAction, idle);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="suspended" value="false" />
      <button type="submit" disabled={pending} aria-label={`Levantar la suspensión de ${name}`} className={secondary}>
        Levantar suspensión
      </button>
      <Feedback state={state} />
    </form>
  );
}

/** Pagar a quien enseñó o devolver a quien aprendió. */
export function DisputeDecision({ sessionId, teacherName, learnerName }: { sessionId: string; teacherName: string; learnerName: string }) {
  const [state, action, pending] = useActionState(settleDisputeAction, idle);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="sessionId" value={sessionId} />
      <NoteField placeholder="Por ejemplo: las dos personas confirmaron por mail que no se conectaron." />
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="decision" value="pay" disabled={pending} className={primary}>
          Se dio: pagar a {teacherName}
        </button>
        <button type="submit" name="decision" value="refund" disabled={pending} className={secondary}>
          No se dio: devolver a {learnerName}
        </button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

type Institution = { id: string; name: string; campuses: { id: string; name: string }[] };

/** Aprobar un dominio (eligiendo universidad y sede) o rechazarlo. */
export function DomainDecision({ domain, institutions }: { domain: string; institutions: Institution[] }) {
  const [state, action, pending] = useActionState(domainDecisionAction, idle);
  const formKey = useFormKey(state);
  const [institutionId, setInstitutionId] = useState("");
  const campuses = institutions.find((i) => i.id === institutionId)?.campuses ?? [];
  const ids = { institution: useId(), campus: useId() };

  return (
    <form key={formKey} action={action} className="space-y-3">
      <input type="hidden" name="domain" value={domain} />
      <input type="hidden" name="institutionId" value={institutionId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={ids.institution} className="block text-xs font-medium text-muted">
            Universidad
          </label>
          <select id={ids.institution} value={institutionId} onChange={(e) => setInstitutionId(e.target.value)} className={field}>
            <option value="">Elegí…</option>
            {institutions.map((institution) => (
              <option key={institution.id} value={institution.id}>
                {institution.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={ids.campus} className="block text-xs font-medium text-muted">
            Sede (opcional: si el dominio es de una sola)
          </label>
          <select id={ids.campus} name="campusId" defaultValue="" disabled={campuses.length === 0} className={field}>
            <option value="">Toda la universidad</option>
            {campuses.map((campus) => (
              <option key={campus.id} value={campus.id}>
                {campus.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="decision" value="approve" disabled={pending || !institutionId} className={primary}>
          Aprobar dominio
        </button>
        <button type="submit" name="decision" value="reject" disabled={pending} className={secondary}>
          Rechazar
        </button>
      </div>
      <p className="text-xs text-muted">
        Si la universidad todavía no está en la lista, hay que cargarla primero desde Supabase (en un PR con migración).
      </p>
      <Feedback state={state} />
    </form>
  );
}

/**
 * Aprobar (acredita a la persona) o rechazar una constancia. El mensaje es
 * obligatorio para rechazar y le llega a la persona; no se pierde si falla.
 */
export function DocumentDecision({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(reviewDocumentAction, idle);
  const formKey = useFormKey(state);
  const [note, setNote] = useState("");
  const noteId = useId();
  const canReject = note.trim().length >= 5;
  return (
    <form key={formKey} action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="note" value={note} />
      <div className="space-y-1">
        <label htmlFor={noteId} className="block text-xs font-medium text-muted">
          Mensaje para {name} (le llega por mail; obligatorio si rechazás)
        </label>
        <textarea id={noteId} value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={300} className={field} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="decision" value="approve" disabled={pending} className={primary}>
          Aprobar y acreditar
        </button>
        <button type="submit" name="decision" value="reject" disabled={pending || !canReject} className={secondary}>
          Rechazar
        </button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

/** Botones para mandar un error de prueba al monitoreo: desde el servidor y desde el navegador (por el túnel). */
export function SentryTest() {
  const [state, action, pending] = useActionState(sentryTestAction, idle);
  const [browserState, setBrowserState] = useState<ActionState>(idle);
  const [sending, startSending] = useTransition();

  function sendFromBrowser() {
    startSending(async () => {
      const eventId = Sentry.captureException(new Error("Prueba de monitoreo enviada desde el navegador"), { tags: { area: "prueba" } });
      const delivered = await Sentry.flush(5000);
      setBrowserState(
        delivered
          ? { status: "success", message: `Enviado desde el navegador. Buscalo en Sentry con el id ${eventId}.` }
          : { status: "error", message: "El navegador no pudo confirmar el envío (¿un bloqueador?)." },
      );
    });
  }

  return (
    <div className="space-y-2">
      <form action={action} className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={secondary}>
          Error de prueba del servidor
        </button>
        <button type="button" onClick={sendFromBrowser} disabled={sending} className={secondary}>
          Error de prueba del navegador
        </button>
      </form>
      <Feedback state={state} />
      <Feedback state={browserState} />
    </div>
  );
}

/** Una tanda de invitaciones a la lista de espera. Pide confirmación: salen emails de verdad. */
export function InviteWave({ max, universities }: { max: number; universities: { id: string; name: string; pending: number }[] }) {
  const [state, action, pending] = useActionState(inviteWaitlistAction, idle);
  const formKey = useFormKey(state);
  const [confirm, setConfirm] = useState(false);
  const [count, setCount] = useState(Math.min(max, 50));
  const [institutionId, setInstitutionId] = useState("");
  const countId = useId();
  const universityId = useId();
  const chosen = universities.find((u) => u.id === institutionId);

  return (
    <form key={formKey} action={action} className="space-y-3">
      <input type="hidden" name="institutionId" value={institutionId} />
      <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
        <div className="space-y-1">
          <label htmlFor={countId} className="block text-sm font-medium">
            Cuántas
          </label>
          <input
            id={countId}
            name="count"
            type="number"
            inputMode="numeric"
            min={1}
            max={Math.max(max, 1)}
            required
            value={count}
            onChange={(event) => {
              setCount(Number(event.target.value));
              setConfirm(false);
            }}
            // Enter no manda: pasa por la confirmación.
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                setConfirm(true);
              }
            }}
            className={field}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={universityId} className="block text-sm font-medium">
            De qué universidad
          </label>
          <select
            id={universityId}
            value={institutionId}
            onChange={(event) => {
              setInstitutionId(event.target.value);
              setConfirm(false);
            }}
            className={field}
          >
            <option value="">Todas, por orden de inscripción</option>
            {universities.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.pending} por invitar)
              </option>
            ))}
          </select>
        </div>
      </div>
      {confirm ? (
        <div className="space-y-2 rounded-xl border border-primary/40 p-3 text-sm">
          <p>
            ¿Mandar {count} {count === 1 ? "invitación" : "invitaciones"}
            {chosen ? ` a gente de ${chosen.name}` : ""}? Salen emails de verdad y no se puede deshacer.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pending} className={primary}>
              {pending ? "Mandando…" : "Sí, mandar"}
            </button>
            <button type="button" onClick={() => setConfirm(false)} disabled={pending} className={secondary}>
              No
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirm(true)} disabled={max === 0 || count < 1} className={primary}>
          Mandar invitaciones…
        </button>
      )}
      <Feedback state={state} />
    </form>
  );
}

/** Estado de un comentario y respuesta opcional (le llega por mail y la ve en la app). */
export function FeedbackDecision({ id, status, canReply }: { id: string; status: FeedbackStatus; canReply: boolean }) {
  const [state, action, pending] = useActionState(updateFeedbackAction, idle);
  const replyId = useId();
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      {canReply ? (
        <div className="space-y-1">
          <label htmlFor={replyId} className="block text-xs font-medium text-muted">
            Respuesta (opcional; le llega por mail y la ve en Comentarios, sin tu nombre)
          </label>
          <textarea id={replyId} name="reply" rows={2} maxLength={2000} className={field} />
        </div>
      ) : (
        <p className="text-xs text-muted">La cuenta se borró: no se puede responder.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {status !== "done" ? (
          <button type="submit" name="status" value="done" disabled={pending} className={primary}>
            Resolver
          </button>
        ) : null}
        {status === "new" ? (
          <button type="submit" name="status" value="seen" disabled={pending} className={secondary}>
            Marcar como visto
          </button>
        ) : null}
        {status === "done" && canReply ? (
          <button type="submit" name="status" value="done" disabled={pending} className={primary}>
            Responder
          </button>
        ) : null}
        {status === "done" ? (
          <button type="submit" name="status" value="seen" disabled={pending} className={secondary}>
            Reabrir
          </button>
        ) : null}
      </div>
      <Feedback state={state} />
    </form>
  );
}

/**
 * Sumar o quitar créditos con motivo. El primer envío (botón o Enter) solo abre
 * la confirmación; recién ahí se ajusta. Los campos no se pierden si falla.
 */
export function CreditAdjustment({ userId, name, availableMinutes }: { userId: string; name: string; availableMinutes: number }) {
  const [state, action, pending] = useActionState(adjustCreditsAction, idle);
  const formKey = useFormKey(state);
  const [confirm, setConfirm] = useState(false);
  const [direction, setDirection] = useState<"add" | "remove">("add");
  const [credits, setCredits] = useState("1");
  const [reason, setReason] = useState("");
  const [handled, setHandled] = useState(state);
  if (state !== handled) {
    setHandled(state);
    setConfirm(false);
    if (state.status === "success") {
      setCredits("1");
      setReason("");
    }
  }
  const creditsId = useId();
  const reasonId = useId();
  const amount = Number(credits.replace(",", "."));
  const amountText = `${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(amount)} ${amount === 1 ? "crédito" : "créditos"}`;
  const edit = () => setConfirm(false);

  return (
    <form
      key={formKey}
      action={action}
      onSubmit={(event) => {
        if (!confirm) {
          event.preventDefault();
          setConfirm(true);
        }
      }}
      className="space-y-3"
    >
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="direction" value={direction} />
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Qué hacer</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["add", "Sumar créditos"],
              ["remove", "Quitar créditos"],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-4 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary-soft has-focus-visible:outline-2 has-focus-visible:outline-ring"
            >
              <input
                type="radio"
                name="direction-choice"
                value={value}
                checked={direction === value}
                onChange={() => {
                  setDirection(value);
                  edit();
                }}
                className="accent-primary"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-[9rem_1fr]">
        <div className="space-y-1">
          <label htmlFor={creditsId} className="block text-sm font-medium">
            Créditos
          </label>
          <input
            id={creditsId}
            name="credits"
            type="number"
            inputMode="decimal"
            min={0.5}
            max={20}
            step={0.5}
            required
            value={credits}
            onChange={(event) => {
              setCredits(event.target.value);
              edit();
            }}
            className={field}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={reasonId} className="block text-sm font-medium">
            Motivo (lo ve la persona)
          </label>
          <input
            id={reasonId}
            name="reason"
            required
            minLength={5}
            maxLength={200}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              edit();
            }}
            placeholder="Por ejemplo: clase del 3/12 que no se registró"
            className={field}
          />
        </div>
      </div>
      {direction === "remove" ? (
        <p className="text-xs text-muted">Se puede quitar hasta lo disponible: el saldo menos lo reservado para clases pedidas.</p>
      ) : null}
      {confirm ? (
        <div className="space-y-2 rounded-xl border border-primary/40 p-3 text-sm">
          <p>
            ¿{direction === "add" ? `Sumar ${amountText} a` : `Quitar ${amountText} de la cuenta de`} {name}? Queda en el registro y le avisamos por mail con el
            motivo.
          </p>
          {direction === "remove" && amount * 60 > availableMinutes ? (
            <p className="font-medium text-danger">Tiene menos disponible que eso: la base lo va a rechazar.</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pending} className={direction === "add" ? primary : danger}>
              {pending ? "Ajustando…" : "Sí, ajustar"}
            </button>
            <button type="button" onClick={edit} disabled={pending} className={secondary}>
              No
            </button>
          </div>
        </div>
      ) : (
        <button type="submit" className={primary}>
          Ajustar…
        </button>
      )}
      <Feedback state={state} />
    </form>
  );
}
