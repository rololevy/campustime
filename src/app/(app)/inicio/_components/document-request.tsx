"use client";

import Link from "next/link";
import { startTransition, useActionState, useId, useState } from "react";
import { useFormStatus } from "react-dom";

import { DOCUMENT_MAX_BYTES } from "@/lib/documents";

import { cancelDocument, requestDocument, type ActionState } from "../actions";

type Institution = { id: string; label: string; campuses: { id: string; name: string }[] };

const idle: ActionState = { status: "idle" };
const inputClass =
  "block w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40";
const buttonClass =
  "inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-70";
const TOO_BIG = "El archivo pesa más de 4 MB. Probá con una foto más chica o un PDF.";

/**
 * Las fotos del celular suelen pesar varios MB: se achican en el navegador
 * (lado mayor de 2200 px, JPG). Si no se puede, va el archivo original y lo
 * valida el servidor.
 */
async function shrinkImage(file: File): Promise<File> {
  if (!/^image\/(jpeg|png)$/.test(file.type) || file.size <= 1_500_000) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** Ver useFormKey en el panel: después de cada resultado, el formulario se vuelve a armar con el estado. */
function useFormKey(state: ActionState): number {
  const [seen, setSeen] = useState(state);
  const [key, setKey] = useState(0);
  if (state !== seen) {
    setSeen(state);
    setKey((value) => value + 1);
  }
  return key;
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass}>
      {pending ? "Enviando…" : "Mandar la constancia"}
    </button>
  );
}

export function DocumentRequestForm({ institutions }: { institutions: Institution[] }) {
  const [state, dispatch] = useActionState(requestDocument, idle);
  const formKey = useFormKey(state);
  const [institutionId, setInstitutionId] = useState("");
  const [campusId, setCampusId] = useState("");
  const [localError, setLocalError] = useState<{ for: ActionState; message: string }>();
  const campuses = institutions.find((institution) => institution.id === institutionId)?.campuses ?? [];
  const ids = { institution: useId(), campus: useId(), file: useId(), hint: useId() };
  const error = localError?.for === state ? localError.message : state.status === "error" ? state.message : undefined;

  async function submit(formData: FormData) {
    setLocalError(undefined);
    const file = formData.get("file");
    if (file instanceof File && file.size > 0) {
      const shrunk = await shrinkImage(file);
      if (shrunk.size > DOCUMENT_MAX_BYTES) {
        setLocalError({ for: state, message: TOO_BIG });
        return;
      }
      formData.set("file", shrunk, shrunk.name);
    }
    startTransition(() => dispatch(formData));
  }

  return (
    <form key={formKey} action={submit} className="space-y-4">
      <input type="hidden" name="institutionId" value={institutionId} />
      <input type="hidden" name="campusId" value={campuses.length > 0 ? campusId : ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={ids.institution} className="mb-1.5 block text-sm font-medium">
            Universidad
          </label>
          <select
            id={ids.institution}
            required
            value={institutionId}
            onChange={(event) => {
              setInstitutionId(event.target.value);
              setCampusId("");
            }}
            className={inputClass}
          >
            <option value="" disabled>
              Elegí tu universidad
            </option>
            {institutions.map((institution) => (
              <option key={institution.id} value={institution.id}>
                {institution.label}
              </option>
            ))}
          </select>
        </div>
        {campuses.length > 0 ? (
          <div>
            <label htmlFor={ids.campus} className="mb-1.5 block text-sm font-medium">
              Sede
            </label>
            <select id={ids.campus} required value={campusId} onChange={(event) => setCampusId(event.target.value)} className={inputClass}>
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
        ) : null}
      </div>
      <div>
        <label htmlFor={ids.file} className="mb-1.5 block text-sm font-medium">
          Tu constancia
        </label>
        <input
          id={ids.file}
          name="file"
          type="file"
          required
          accept="application/pdf,image/jpeg,image/png"
          aria-describedby={ids.hint}
          aria-invalid={error ? true : undefined}
          className="block w-full text-sm text-muted file:mr-3 file:rounded-full file:border-0 file:bg-primary-soft file:px-4 file:py-2 file:font-medium file:text-foreground hover:file:bg-surface"
        />
        <p id={ids.hint} className="mt-1.5 text-sm text-muted">
          De alumno regular, o de trabajo si sos docente o nodocente. PDF o foto (JPG o PNG), hasta 4 MB. Tienen que verse tu
          nombre, la universidad y que es de este año.
        </p>
      </div>
      <p className="text-sm text-muted">
        La revisa una persona del equipo. Apenas decide, borramos el archivo; si en 30 días nadie la revisó, la descartamos y
        también se borra.{" "}
        <Link href="/privacidad" className="font-medium text-primary underline-offset-4 hover:underline">
          Política de privacidad
        </Link>
        .
      </p>
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
      <SubmitButton />
    </form>
  );
}

export function PendingDocument({ id, institution, sentOn }: { id: string; institution: string; sentOn: string }) {
  const [state, action, pending] = useActionState(cancelDocument, idle);
  return (
    <div className="mt-4 space-y-2 rounded-xl bg-surface p-4 text-sm">
      <p>
        <span className="font-medium">Tu constancia está en revisión</span> ({institution}, enviada el {sentOn}). Te avisamos por mail
        cuando la revisemos.
      </p>
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" disabled={pending} className="font-medium text-danger underline-offset-4 hover:underline disabled:opacity-60">
          Cancelar el pedido
        </button>
      </form>
      {state.status === "error" ? (
        <p role="alert" className="font-medium text-danger">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
