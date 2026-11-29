"use client";

import { useActionState } from "react";

import type { ActionState } from "../../inicio/actions";
import { acceptTermsAction } from "../actions";

export function AcceptForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(acceptTermsAction, { status: "idle" } as ActionState);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" name="adult" required className="mt-1 size-4 accent-primary" />
        <span>Tengo 18 años o más.</span>
      </label>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" name="accept" required className="mt-1 size-4 accent-primary" />
        <span>
          Leí y acepto los{" "}
          <a href="/terminos" target="_blank" className="font-medium text-primary underline underline-offset-2">
            Términos y condiciones
          </a>{" "}
          y la{" "}
          <a href="/privacidad" target="_blank" className="font-medium text-primary underline underline-offset-2">
            Política de privacidad
          </a>
          , incluido que mis datos se guarden en servidores fuera de la Argentina (Brasil, Estados Unidos y la Unión Europea).
        </span>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
      >
        Aceptar y continuar
      </button>
      {state.status === "error" ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
