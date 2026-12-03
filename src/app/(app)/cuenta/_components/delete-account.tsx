"use client";

import { useActionState, useId, useState } from "react";

import type { ActionState } from "../../inicio/actions";
import { deleteAccountAction } from "../actions";

const CONFIRMATION = "BORRAR";

export function DeleteAccount({ balance }: { balance: string | null }) {
  const [state, action, pending] = useActionState(deleteAccountAction, { status: "idle" } as ActionState);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const id = useId();

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center justify-center rounded-full border border-danger/50 px-4 text-sm font-medium text-danger hover:bg-surface"
      >
        Borrar mi cuenta…
      </button>
    );
  }

  return (
    <form action={action} className="space-y-4 rounded-xl border border-danger/40 p-4">
      <div className="space-y-2 text-sm">
        <p className="font-medium">Esto no se puede deshacer. Al borrar tu cuenta:</p>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>Se borran tu perfil, tus habilidades, tus horarios, tus chats, tus reseñas y tus afiliaciones.</li>
          <li>Se cancelan tus clases pendientes y se devuelven los créditos reservados a cada persona.</li>
          <li>
            {balance ? `Tus ${balance} pasan al fondo solidario` : "Tu saldo pasa al fondo solidario"}: los créditos no se pueden cobrar ni transferir
            después.
          </li>
          <li>Los reportes que hiciste se conservan sin tu nombre, para que moderación pueda seguir actuando.</li>
        </ul>
        <p className="text-muted">Te conviene descargar tus datos antes.</p>
      </div>
      <div className="space-y-1">
        <label htmlFor={id} className="block text-sm font-medium">
          Escribí <strong>{CONFIRMATION}</strong> para confirmar
        </label>
        <input
          id={id}
          name="confirmation"
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="block w-48 rounded-xl border border-border bg-background px-3.5 py-2 text-base shadow-xs focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending || text.trim().toUpperCase() !== CONFIRMATION}
          className="inline-flex h-10 items-center justify-center rounded-full bg-danger px-4 text-sm font-semibold text-danger-foreground hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Borrando…" : "Borrar mi cuenta para siempre"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface">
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
