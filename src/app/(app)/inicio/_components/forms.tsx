"use client";

import { useActionState } from "react";

import { MEMBER_ROLES, ROLE_LABELS, type MemberRole } from "@/lib/validation/waitlist";

import {
  chooseCampus,
  confirmAffiliationCode,
  requestDomain,
  saveProfile,
  sendAffiliationCode,
  type ActionState,
  type CodeState,
} from "../actions";

const inputClass =
  "block w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground shadow-xs placeholder:text-muted/70 focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40 aria-invalid:border-danger";
const buttonClass =
  "inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-70";
const idle: ActionState = { status: "idle" };

function Feedback({ state }: { state: ActionState }) {
  if (!state.message) return null;
  return (
    <p aria-live="polite" className={`text-sm font-medium ${state.status === "error" ? "text-danger" : "text-success"}`}>
      {state.message}
    </p>
  );
}

export function ProfileForm({ displayName, roleType }: { displayName: string; roleType: MemberRole | null }) {
  const [state, action, pending] = useActionState(saveProfile, idle);
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
      <div>
        <label htmlFor="displayName" className="mb-1.5 block text-sm font-medium">
          Nombre
        </label>
        <input id="displayName" name="displayName" required maxLength={60} defaultValue={displayName} className={inputClass} />
      </div>
      <div>
        <label htmlFor="roleType" className="mb-1.5 block text-sm font-medium">
          Sos…
        </label>
        <select key={roleType ?? ""} id="roleType" name="roleType" required defaultValue={roleType ?? ""} className={inputClass}>
          <option value="" disabled>
            Elegí una opción
          </option>
          {MEMBER_ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Guardando…" : "Guardar"}
      </button>
      <div className="sm:col-span-3">
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function AccreditationForm() {
  const [emailState, sendAction, sending] = useActionState(sendAffiliationCode, { step: "email" } as CodeState);
  const [codeState, confirmAction, confirming] = useActionState(confirmAffiliationCode, {
    step: "code",
    email: "",
  } as CodeState);

  if (codeState.step === "done") {
    return (
      <p role="status" className="font-medium text-success">
        {codeState.status === "active"
          ? "¡Listo, quedaste acreditado!"
          : "Verificamos tu email. Tu universidad todavía no está registrada: completá el pedido de abajo."}
      </p>
    );
  }

  if (emailState.step === "code") {
    const error = codeState.step === "code" ? codeState.error : undefined;
    return (
      <form action={confirmAction} className="space-y-4">
        <input type="hidden" name="email" value={emailState.email} />
        <p role="status" className="text-sm text-muted">
          Te mandamos un código de 6 números a <strong className="text-foreground">{emailState.email}</strong>.
          Revisá también la carpeta de spam.
        </p>
        <div>
          <label htmlFor="affiliation-code" className="mb-1.5 block text-sm font-medium">
            Código
          </label>
          <input
            id="affiliation-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            className={`${inputClass} max-w-48 text-center font-mono text-xl tracking-[0.4em]`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "affiliation-code-error" : undefined}
          />
          {error ? (
            <p id="affiliation-code-error" className="mt-1.5 text-sm font-medium text-danger">
              {error}
            </p>
          ) : null}
        </div>
        <button type="submit" disabled={confirming} className={buttonClass}>
          {confirming ? "Verificando…" : "Confirmar"}
        </button>
      </form>
    );
  }

  const error = emailState.step === "email" ? emailState.error : undefined;
  return (
    <form action={sendAction} className="space-y-4">
      <div>
        <label htmlFor="institutional-email" className="mb-1.5 block text-sm font-medium">
          Tu email institucional
        </label>
        <input
          id="institutional-email"
          name="email"
          type="email"
          inputMode="email"
          required
          defaultValue={emailState.step === "email" ? emailState.email : undefined}
          placeholder="vos@alumnos.frgp.utn.edu.ar"
          className={inputClass}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "institutional-email-error" : "institutional-email-hint"}
        />
        {error ? (
          <p id="institutional-email-error" className="mt-1.5 text-sm font-medium text-danger">
            {error}
          </p>
        ) : (
          <p id="institutional-email-hint" className="mt-1.5 text-sm text-muted">
            El que te dio tu universidad. Te mandamos un código para confirmar que es tuyo.
          </p>
        )}
      </div>
      <button type="submit" disabled={sending} className={buttonClass}>
        {sending ? "Enviando…" : "Mandame el código"}
      </button>
    </form>
  );
}

export function CampusPicker({
  affiliationId,
  institution,
  campuses,
}: {
  affiliationId: string;
  institution: string;
  campuses: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(chooseCampus, idle);
  return (
    <form action={action} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
      <input type="hidden" name="affiliationId" value={affiliationId} />
      <div className="flex-1">
        <label htmlFor={`campus-${affiliationId}`} className="mb-1.5 block text-sm font-medium">
          ¿En qué sede de {institution} estás?
        </label>
        <select id={`campus-${affiliationId}`} name="campusId" required defaultValue="" className={inputClass}>
          <option value="" disabled>
            Elegí tu sede
          </option>
          {campuses.map((campus) => (
            <option key={campus.id} value={campus.id}>
              {campus.name}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" disabled={pending} className={buttonClass}>
        Guardar sede
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function DomainRequestForm({ domain }: { domain: string }) {
  const [state, action, pending] = useActionState(requestDomain, idle);
  if (state.status === "success") return <Feedback state={state} />;
  return (
    <form action={action} className="mt-3 space-y-4">
      <p className="text-sm text-muted">
        Todavía no tenemos registrado el dominio <strong className="text-foreground">{domain}</strong>. Contanos de
        qué universidad es y lo sumamos.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="universityName" className="mb-1.5 block text-sm font-medium">
            Universidad
          </label>
          <input id="universityName" name="universityName" required maxLength={160} className={inputClass} />
        </div>
        <div>
          <label htmlFor="campusName" className="mb-1.5 block text-sm font-medium">
            Sede o facultad <span className="font-normal text-muted">(opcional)</span>
          </label>
          <input id="campusName" name="campusName" maxLength={120} className={inputClass} />
        </div>
      </div>
      <button type="submit" disabled={pending} className={buttonClass}>
        Sumar mi universidad
      </button>
      <Feedback state={state} />
    </form>
  );
}
