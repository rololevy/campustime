"use client";

import { useActionState, useId, useState } from "react";

import { FEEDBACK_KINDS, FEEDBACK_MAX, type FeedbackKind } from "@/lib/feedback";

import type { ActionState } from "../../inicio/actions";
import { sendFeedbackAction } from "../actions";

const idle: ActionState = { status: "idle" };

export function FeedbackForm({ page }: { page?: string }) {
  const [state, action, pending] = useActionState(sendFeedbackAction, idle);
  // Campos controlados: si algo falla, lo escrito no se pierde; se vacían solo al mandar bien.
  const [kind, setKind] = useState<FeedbackKind | "">("");
  const [body, setBody] = useState("");
  // Tras cada acción React resetea el formulario: con otra clave se vuelve a armar con el estado.
  const [formKey, setFormKey] = useState(0);
  const [handled, setHandled] = useState(state);
  if (state !== handled) {
    setHandled(state);
    setFormKey((value) => value + 1);
    if (state.status === "success") {
      setKind("");
      setBody("");
    }
  }
  const bodyId = useId();
  const hintId = useId();

  return (
    <form key={formKey} action={action} className="space-y-4">
      {page ? <input type="hidden" name="page" value={page} /> : null}
      <input type="hidden" name="kind" value={kind} />
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">¿De qué se trata?</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.entries(FEEDBACK_KINDS) as [FeedbackKind, string][]).map(([value, label]) => (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-2 rounded-full border border-border px-4 py-2 text-sm has-checked:border-primary has-checked:bg-primary-soft has-focus-visible:outline-2 has-focus-visible:outline-ring"
            >
              <input
                type="radio"
                name="kind-choice"
                value={value}
                required
                checked={kind === value}
                onChange={() => setKind(value)}
                className="accent-primary"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="space-y-1">
        <label htmlFor={bodyId} className="block text-sm font-medium">
          Contanos
        </label>
        <textarea
          id={bodyId}
          name="body"
          rows={5}
          required
          minLength={5}
          maxLength={FEEDBACK_MAX}
          aria-describedby={hintId}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Por ejemplo: en el celular no puedo cambiar mis horarios."
          className="block w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground shadow-xs placeholder:text-muted focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40"
        />
        <p id={hintId} className="text-sm text-muted">
          {page ? `Guardamos que lo mandaste desde ${page}, para entender mejor el contexto. ` : ""}No pongas datos de otras personas.
        </p>
      </div>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
      >
        {pending ? "Mandando…" : "Mandar comentario"}
      </button>
      {state.status === "error" ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.message}
        </p>
      ) : null}
      {state.status === "success" ? (
        <p role="status" className="text-sm font-medium text-success">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
