"use client";

import { useActionState, useId, useState } from "react";

import { jitsiUrl, type Stage } from "@/lib/sessions";

import type { ActionState } from "../../inicio/actions";
import {
  cancelSessionAction,
  confirmSessionAction,
  disputeSessionAction,
  respondSessionAction,
} from "../actions";

const idle: ActionState = { status: "idle" };
const inputClass =
  "block w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground shadow-xs placeholder:text-muted/70 focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40";
const primary =
  "inline-flex h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-70";
const secondary =
  "inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-70";

function ErrorText({ state }: { state: ActionState }) {
  return state.status === "error" ? (
    <p role="alert" className="text-sm font-medium text-danger">
      {state.message}
    </p>
  ) : null;
}

export function SessionActions({ sessionId, stage, otherName }: { sessionId: string; stage: Stage; otherName: string }) {
  switch (stage) {
    case "respond":
      return <RespondForm sessionId={sessionId} />;
    case "waiting_response":
    case "upcoming":
      return <CancelButton sessionId={sessionId} />;
    case "confirm":
      return <ConfirmOrDispute sessionId={sessionId} otherName={otherName} />;
    case "waiting_learner":
      return <DisputeToggle sessionId={sessionId} />;
    default:
      return null;
  }
}

function RespondForm({ sessionId }: { sessionId: string }) {
  const [state, action, pending] = useActionState(respondSessionAction, idle);
  const [url, setUrl] = useState("");
  const inputId = useId();
  return (
    <div className="space-y-3">
      <form action={action} className="space-y-3">
        <input type="hidden" name="sessionId" value={sessionId} />
        <div className="space-y-1.5">
          <label htmlFor={inputId} className="block text-sm font-medium">
            Link de la videollamada
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id={inputId}
              name="meetingUrl"
              type="url"
              required
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://meet.google.com/…"
              maxLength={300}
              className={`${inputClass} min-w-0 flex-1 basis-64`}
            />
            <button type="button" onClick={() => setUrl(jitsiUrl())} className={secondary}>
              Generar link de Jitsi
            </button>
          </div>
          <p className="text-xs text-muted">Meet, Zoom, Jitsi o el que uses. Solo lo ve la otra persona.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* La decisión la manda el botón que se usó (Enter en el link equivale a "Aceptar"). */}
          <button type="submit" name="decision" value="accept" disabled={pending} className={primary}>
            Aceptar
          </button>
          <button type="submit" formNoValidate name="decision" value="reject" disabled={pending} className={secondary}>
            No puedo
          </button>
        </div>
      </form>
      <ErrorText state={state} />
    </div>
  );
}

function CancelButton({ sessionId }: { sessionId: string }) {
  const [state, action, pending] = useActionState(cancelSessionAction, idle);
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={secondary}>
        Cancelar la clase
      </button>
    );
  }
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="sessionId" value={sessionId} />
      <p className="text-sm">¿Seguro? Le vamos a avisar a la otra persona y se liberan los créditos reservados.</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={primary}>
          Sí, cancelar
        </button>
        <button type="button" onClick={() => setAsking(false)} className={secondary}>
          No
        </button>
      </div>
      <ErrorText state={state} />
    </form>
  );
}

function ConfirmOrDispute({ sessionId, otherName }: { sessionId: string; otherName: string }) {
  const [state, action, pending] = useActionState(confirmSessionAction, idle);
  const [disputing, setDisputing] = useState(false);
  if (disputing) return <DisputeForm sessionId={sessionId} onCancel={() => setDisputing(false)} />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <form action={action}>
          <input type="hidden" name="sessionId" value={sessionId} />
          <button type="submit" disabled={pending} className={primary}>
            Sí, la clase se dio
          </button>
        </form>
        <button type="button" onClick={() => setDisputing(true)} className={secondary}>
          Hubo un problema
        </button>
      </div>
      <ErrorText state={state} />
      <p className="text-xs text-muted">Confirmá solo si la clase con {otherName} ocurrió de verdad.</p>
    </div>
  );
}

function DisputeToggle({ sessionId }: { sessionId: string }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={secondary}>
        Hubo un problema
      </button>
    );
  }
  return <DisputeForm sessionId={sessionId} onCancel={() => setOpen(false)} />;
}

function DisputeForm({ sessionId, onCancel }: { sessionId: string; onCancel: () => void }) {
  const [state, action, pending] = useActionState(disputeSessionAction, idle);
  const inputId = useId();
  return (
    <form action={action} className="mt-1 space-y-2">
      <input type="hidden" name="sessionId" value={sessionId} />
      <label htmlFor={inputId} className="block text-sm font-medium">
        ¿Qué pasó?
      </label>
      <textarea
        id={inputId}
        name="reason"
        required
        minLength={10}
        maxLength={500}
        rows={3}
        placeholder="Por ejemplo: no se conectó, o la clase duró mucho menos."
        className={inputClass}
      />
      <p className="text-xs text-muted">Moderación lo revisa y les escribe. Mientras tanto, los créditos quedan reservados.</p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={primary}>
          Avisar a moderación
        </button>
        <button type="button" onClick={onCancel} className={secondary}>
          Volver
        </button>
      </div>
      <ErrorText state={state} />
    </form>
  );
}
