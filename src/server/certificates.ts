import "server-only";

import type { Certificate } from "@/lib/certificates";
import { createServerSupabase } from "@/lib/supabase/server";

export type IssueResult = { ok: true; certificate: Certificate } | { ok: false; status: number; message: string };

/** Emite (o reutiliza) el certificado de horas enseñadas de quien está en sesión. */
export async function issueMyCertificate(): Promise<IssueResult> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("issue_teaching_certificate");
  const certificate = (data as Certificate[] | null)?.[0];
  if (error || !certificate) {
    const message = error?.message ?? "";
    if (message.includes("nothing_to_certify")) return { ok: false, status: 404, message: "Todavía no diste ninguna clase completada." };
    if (message.includes("rate_limited")) return { ok: false, status: 429, message: "Generaste muchos certificados hoy. Probá de nuevo mañana." };
    if (message.includes("not_authenticated")) return { ok: false, status: 401, message: "Tu sesión venció. Volvé a ingresar." };
    console.error("[certificado] issue_teaching_certificate:", message);
    return { ok: false, status: 500, message: "No pudimos generar el certificado. Probá de nuevo." };
  }
  return { ok: true, certificate };
}

/** Verificación pública por código. */
export async function findCertificate(code: string): Promise<Certificate | null> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("verify_teaching_certificate", { p_code: code });
  if (error) console.error("[certificado] verify_teaching_certificate:", error.message);
  return (data as Certificate[] | null)?.[0] ?? null;
}
