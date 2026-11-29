"use client";

import { useActionState, useId, useState, useTransition } from "react";

import { startEnrollmentAction, verifyCodeAction, type EnrollState, type VerifyState } from "../actions";

const primary =
  "inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60";

/** Campo de código de 6 dígitos + verificar. */
function CodeForm({ factorId, next, label }: { factorId: string; next: string; label: string }) {
  const [state, action, pending] = useActionState(verifyCodeAction, { status: "idle" } as VerifyState);
  const id = useId();
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="factorId" value={factorId} />
      <input type="hidden" name="next" value={next} />
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-sm font-medium">
          {label}
        </label>
        <input
          id={id}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          autoFocus
          placeholder="123456"
          className="block w-40 rounded-xl border border-border bg-background px-3.5 py-2.5 text-center font-mono text-xl tracking-[0.3em] shadow-xs focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40"
        />
      </div>
      <button type="submit" disabled={pending} className={primary}>
        Verificar
      </button>
      {state.status === "error" ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

/** Ya tiene la app configurada: solo pedir el código para esta sesión. */
export function VerifyForm({ factorId, next }: { factorId: string; next: string }) {
  return <CodeForm factorId={factorId} next={next} label="Código de tu app autenticadora" />;
}

/** Primera vez: generar el QR, escanearlo y confirmar con un código. */
export function EnrollForm({ next }: { next: string }) {
  const [state, setState] = useState<EnrollState>({ status: "idle" });
  const [pending, startTransition] = useTransition();

  if (state.status !== "ready") {
    return (
      <div className="space-y-3">
        <button type="button" disabled={pending} onClick={() => startTransition(async () => setState(await startEnrollmentAction()))} className={primary}>
          {pending ? "Preparando…" : "Configurar la app autenticadora"}
        </button>
        {state.status === "error" ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {state.message}
          </p>
        ) : null}
      </div>
    );
  }

  const { enrollment } = state;
  return (
    <div className="space-y-5">
      <ol className="list-decimal space-y-4 pl-5 text-sm">
        <li>
          Abrí tu app (Google Authenticator, Microsoft Authenticator, 1Password, Bitwarden…) y escaneá este código:
          {/* eslint-disable-next-line @next/next/no-img-element -- es un SVG en data URL generado por Supabase */}
          <img src={enrollment.qrCode} alt="Código QR para la app autenticadora" width={180} height={180} className="mt-3 rounded-xl border border-border bg-white p-2" />
          <details className="mt-2">
            <summary className="cursor-pointer text-muted">¿No podés escanear? Cargá la clave a mano</summary>
            <code className="mt-1 block rounded-lg bg-surface px-3 py-2 font-mono text-sm break-all select-all">{enrollment.secret}</code>
          </details>
        </li>
        <li>
          <CodeForm factorId={enrollment.factorId} next={next} label="Escribí el código de 6 números que muestra la app" />
        </li>
      </ol>
    </div>
  );
}
