"use server";

import { redirect } from "next/navigation";
import * as z from "zod";

import { safeAdminNext } from "@/lib/admin";
import { otpCodeSchema } from "@/lib/validation/auth";
import { getMyStaffRole } from "@/server/admin";
import { getSessionUserId } from "@/server/auth";
import { startTotpEnrollment, verifyTotpCode, type Enrollment } from "@/server/mfa";

export type EnrollState = { status: "idle" } | { status: "ready"; enrollment: Enrollment } | { status: "error"; message: string };
export type VerifyState = { status: "idle" | "error"; message?: string };

/** Solo el equipo configura la app autenticadora desde acá. */
async function isStaff(): Promise<boolean> {
  return Boolean((await getSessionUserId()) && (await getMyStaffRole()));
}

export async function startEnrollmentAction(): Promise<EnrollState> {
  if (!(await isStaff())) return { status: "error", message: "No tenés acceso al panel." };
  const result = await startTotpEnrollment();
  return result.ok ? { status: "ready", enrollment: result.enrollment } : { status: "error", message: result.message };
}

export async function verifyCodeAction(_previous: VerifyState, formData: FormData): Promise<VerifyState> {
  if (!(await isStaff())) return { status: "error", message: "No tenés acceso al panel." };
  const factorId = z.uuid().safeParse(formData.get("factorId"));
  const code = otpCodeSchema.safeParse(formData.get("code"));
  if (!factorId.success) return { status: "error", message: "Volvé a empezar la configuración." };
  if (!code.success) return { status: "error", message: code.error.issues[0]?.message };

  const result = await verifyTotpCode(factorId.data, code.data);
  if (!result.ok) return { status: "error", message: result.message };
  redirect(safeAdminNext(formData.get("next")));
}
