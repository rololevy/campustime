"use client";

import { useActionState, useState } from "react";

import { blockAction, unblockAction } from "../_lib/moderation-actions";
import type { ActionState } from "../inicio/actions";

const secondary =
  "inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60";

/** Bloquear con confirmación (cancela las clases futuras pendientes entre las dos personas). */
export function BlockButton({ userId, name }: { userId: string; name: string }) {
  const [state, action, pending] = useActionState(blockAction, { status: "idle" } as ActionState);
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={secondary}>
        Bloquear
      </button>
    );
  }
  return (
    <form action={action} className="w-full space-y-2 rounded-xl border border-border p-4">
      <input type="hidden" name="userId" value={userId} />
      <p className="text-sm">
        ¿Bloquear a {name}? No van a poder verse en la búsqueda, escribirse ni pedirse clases, y se cancelan las clases futuras pendientes entre
        ustedes. No le avisamos.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-10 items-center justify-center rounded-full bg-danger px-4 text-sm font-semibold text-danger-foreground hover:opacity-90 disabled:opacity-60"
        >
          Sí, bloquear
        </button>
        <button type="button" onClick={() => setAsking(false)} className={secondary}>
          No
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

export function UnblockButton({ userId, name }: { userId: string; name: string }) {
  return (
    <form action={unblockAction}>
      <input type="hidden" name="userId" value={userId} />
      <button type="submit" aria-label={`Desbloquear a ${name}`} className={secondary}>
        Desbloquear
      </button>
    </form>
  );
}
