"use client";

import { useActionState, useId, useRef, useState } from "react";

import { CONTEXT_LABELS, REASON_LABELS, REPORT_REASONS, type ReportContext, type ReportReason } from "@/lib/moderation";

import { reportAction } from "../_lib/moderation-actions";
import type { ActionState } from "../inicio/actions";

type Props = {
  reportedId: string;
  reportedName: string;
  context: ReportContext;
  contextId?: string;
  /** "link": texto chico (para mensajes y reseñas); "button": botón con borde. */
  variant?: "link" | "button";
};

const triggerClass = {
  link: "text-xs font-medium text-muted underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring",
  button:
    "inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
};

/** Botón que abre un diálogo para reportar a una persona (perfil, mensaje o reseña). */
export function ReportButton({ reportedId, reportedName, context, contextId, variant = "button" }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(0);

  return (
    <>
      <button
        type="button"
        className={triggerClass[variant]}
        onClick={() => {
          setOpened((n) => n + 1);
          dialog.current?.showModal();
        }}
      >
        {context === "profile" ? "Reportar" : `Reportar ${CONTEXT_LABELS[context]}`}
      </button>
      <dialog
        ref={dialog}
        className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-2xl border border-border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/50"
      >
        {/* key: el formulario arranca de cero cada vez que se abre. */}
        <ReportForm
          key={opened}
          reportedId={reportedId}
          reportedName={reportedName}
          context={context}
          contextId={contextId}
          onClose={() => dialog.current?.close()}
        />
      </dialog>
    </>
  );
}

function ReportForm({ reportedId, reportedName, context, contextId, onClose }: Omit<Props, "variant"> & { onClose: () => void }) {
  const [state, action, pending] = useActionState(reportAction, { status: "idle" } as ActionState);
  const [reason, setReason] = useState<ReportReason | "">("");
  const titleId = useId();
  const detailsId = useId();

  if (state.status === "success") {
    return (
      <div className="space-y-4 p-6" role="status">
        <h2 className="text-lg font-semibold">Reporte enviado</h2>
        <p className="text-muted">{state.message}</p>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
        >
          Cerrar
        </button>
      </div>
    );
  }

  return (
    <form action={action} aria-labelledby={titleId} className="space-y-4 p-6">
      <input type="hidden" name="reportedId" value={reportedId} />
      <input type="hidden" name="context" value={context} />
      {contextId ? <input type="hidden" name="contextId" value={contextId} /> : null}
      <div>
        <h2 id={titleId} className="text-lg font-semibold">
          Reportar {context === "profile" ? `a ${reportedName}` : `${CONTEXT_LABELS[context]} de ${reportedName}`}
        </h2>
        <p className="mt-1 text-sm text-muted">Solo lo ve el equipo de moderación: no le contamos a {reportedName} quién hizo el reporte.</p>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="mb-1 text-sm font-medium">¿Qué pasó?</legend>
        {REPORT_REASONS.map((value) => (
          <label key={value} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-surface">
            <input
              type="radio"
              name="reason"
              value={value}
              required
              checked={reason === value}
              onChange={() => setReason(value)}
              className="size-4 accent-primary"
            />
            <span className="text-sm">{REASON_LABELS[value]}</span>
          </label>
        ))}
      </fieldset>

      <div className="space-y-1">
        <label htmlFor={detailsId} className="block text-sm font-medium">
          Contanos más {reason === "other" ? null : <span className="font-normal text-muted">(opcional)</span>}
        </label>
        <textarea
          id={detailsId}
          name="details"
          rows={3}
          maxLength={1000}
          required={reason === "other"}
          className="block w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base shadow-xs focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40"
        />
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 text-sm">
        <input type="checkbox" name="alsoBlock" className="mt-0.5 size-4 accent-primary" />
        <span>
          Bloquear también a {reportedName}
          <span className="block text-xs text-muted">No van a poder verse en la búsqueda, escribirse ni pedirse clases.</span>
        </span>
      </label>

      {state.status === "error" ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.message}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
        >
          Enviar reporte
        </button>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
