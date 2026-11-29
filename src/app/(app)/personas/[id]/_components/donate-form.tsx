"use client";

import { useActionState, useId, useState } from "react";

import { formatCredits } from "@/lib/credits";
import { DONATION_AMOUNTS } from "@/lib/donations";

import type { ActionState } from "../../../inicio/actions";
import { donateAction } from "../actions";

const idle: ActionState = { status: "idle" };
const fieldClass =
  "block w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground shadow-xs placeholder:text-muted/70 focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40";
const secondary =
  "inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function DonateForm({ toUserId, name, availableMinutes }: { toUserId: string; name: string; availableMinutes: number }) {
  const [state, action, pending] = useActionState(donateAction, idle);
  const [open, setOpen] = useState(false);
  const ids = { amount: useId(), memo: useId() };
  const amounts = DONATION_AMOUNTS.filter((minutes) => minutes <= availableMinutes);

  if (state.status === "success") {
    return (
      <p role="status" className="rounded-xl bg-primary-soft px-4 py-3 text-sm">
        {state.message} Le avisamos por mail.
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={secondary}>
        Regalale créditos
      </button>
    );
  }
  if (amounts.length === 0) {
    return <p className="text-sm text-muted">Necesitás al menos {formatCredits(30)} disponible para regalar.</p>;
  }

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="toUserId" value={toUserId} />
      <p className="text-sm text-muted">
        Si {name} te ayudó o lo necesita, podés regalarle parte de tus créditos. Tenés {formatCredits(availableMinutes)} disponibles; el tope es de 5
        créditos cada 30 días.
      </p>
      <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
        <div className="space-y-1">
          <label htmlFor={ids.amount} className="block text-sm font-medium">
            Cuánto
          </label>
          <select id={ids.amount} name="minutes" defaultValue={amounts[0]} className={fieldClass}>
            {amounts.map((minutes) => (
              <option key={minutes} value={minutes}>
                {formatCredits(minutes)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={ids.memo} className="block text-sm font-medium">
            Mensaje <span className="font-normal text-muted">(opcional)</span>
          </label>
          <input id={ids.memo} name="memo" maxLength={200} placeholder="¡Gracias por la ayuda!" className={fieldClass} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
        >
          Regalar
        </button>
        <button type="button" onClick={() => setOpen(false)} className={secondary}>
          Cancelar
        </button>
      </div>
      {state.status === "error" ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
