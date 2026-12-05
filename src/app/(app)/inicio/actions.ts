"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import * as z from "zod";

import { documentRequestSchema } from "@/lib/documents";
import { loginEmailSchema, otpCodeSchema } from "@/lib/validation/auth";
import { domainRequestSchema, profileSchema } from "@/lib/validation/profile";
import {
  requestAffiliationCode,
  setAffiliationCampus,
  submitDomainRequest,
  updateProfile,
  verifyAffiliationCode,
} from "@/server/accreditation";
import { getSessionUserId } from "@/server/auth";
import { cancelMyDocumentRequest, requestDocumentVerification, sweepDocumentFiles } from "@/server/documents";

export type ActionState = { status: "idle" | "success" | "error"; message?: string };

const NOT_SIGNED_IN: ActionState = { status: "error", message: "Tu sesión venció. Volvé a ingresar." };

export async function saveProfile(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return NOT_SIGNED_IN;

  const parsed = profileSchema.safeParse({
    displayName: formData.get("displayName"),
    roleType: formData.get("roleType"),
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const result = await updateProfile(userId, parsed.data.displayName, parsed.data.roleType);
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  return { status: "success", message: "Guardado." };
}

export type CodeState =
  | { step: "email"; error?: string; email?: string }
  | { step: "code"; email: string; error?: string }
  | { step: "done"; status: "active" | "pending_domain" };

export async function sendAffiliationCode(_previous: CodeState, formData: FormData): Promise<CodeState> {
  const userId = await getSessionUserId();
  if (!userId) return { step: "email", error: NOT_SIGNED_IN.message };

  const email = loginEmailSchema.safeParse(formData.get("email"));
  if (!email.success) {
    return { step: "email", error: email.error.issues[0]?.message, email: String(formData.get("email") ?? "") };
  }

  const result = await requestAffiliationCode(userId, email.data);
  if (!result.ok) return { step: "email", error: result.message, email: email.data };
  return { step: "code", email: email.data };
}

export async function confirmAffiliationCode(_previous: CodeState, formData: FormData): Promise<CodeState> {
  const email = String(formData.get("email") ?? "");
  const userId = await getSessionUserId();
  if (!userId) return { step: "code", email, error: NOT_SIGNED_IN.message };

  const code = otpCodeSchema.safeParse(formData.get("code"));
  if (!code.success) return { step: "code", email, error: code.error.issues[0]?.message };

  const result = await verifyAffiliationCode(code.data);
  if (!result.ok) return { step: "code", email, error: result.message };
  refresh();
  return { step: "done", status: result.status };
}

export async function chooseCampus(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const affiliationId = formData.get("affiliationId");
  const campusId = formData.get("campusId");
  if (typeof affiliationId !== "string" || typeof campusId !== "string" || !campusId) {
    return { status: "error", message: "Elegí tu sede." };
  }
  const result = await setAffiliationCampus(affiliationId, campusId);
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  return { status: "success" };
}

export async function requestDomain(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const parsed = domainRequestSchema.safeParse({
    universityName: formData.get("universityName"),
    campusName: formData.get("campusName") ?? "",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const result = await submitDomainRequest(parsed.data.universityName, parsed.data.campusName);
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  return { status: "success", message: "¡Gracias! Te avisamos cuando sumemos tu universidad." };
}

/** Acreditación con constancia: el archivo llega en el formulario y lo valida el servidor. */
export async function requestDocument(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const parsed = documentRequestSchema.safeParse({
    institutionId: formData.get("institutionId"),
    campusId: formData.get("campusId") ?? "",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { status: "error", message: "Elegí el archivo de tu constancia." };

  const result = await requestDocumentVerification(file, parsed.data.institutionId, parsed.data.campusId);
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  return { status: "success", message: "Recibimos tu constancia. La revisamos y te avisamos por mail." };
}

export async function cancelDocument(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return NOT_SIGNED_IN;
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Pedido inválido." };
  const result = await cancelMyDocumentRequest(id.data);
  if (!result.ok) return { status: "error", message: result.message };
  after(() => sweepDocumentFiles());
  refresh();
  return { status: "success", message: "Cancelaste el pedido y borramos el archivo." };
}
