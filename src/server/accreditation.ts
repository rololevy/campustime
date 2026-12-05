import "server-only";

import { affiliationCodeEmail } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/send";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { affiliationCodeErrorMessage, verificationMessage } from "@/lib/validation/profile";

export type Result = { ok: true } | { ok: false; message: string };

/**
 * Genera un código para el email institucional y lo envía. El código lo genera
 * la base (solo con la clave del servidor) y nunca vuelve al navegador.
 */
export async function requestAffiliationCode(userId: string, email: string): Promise<Result> {
  const admin = createAdminClient();
  const { data: rows, error } = await admin.rpc("request_affiliation_code", { p_user_id: userId, p_email: email });
  const data = rows as { code: string; expires_at: string }[] | null;

  if (error || !data?.[0]) {
    if (error) console.error("[acreditación] request_affiliation_code:", error.message);
    return { ok: false, message: affiliationCodeErrorMessage(error?.message ?? "") };
  }

  try {
    await sendEmail(affiliationCodeEmail(email, data[0].code));
  } catch (sendError) {
    console.error("[acreditación] envío del código:", (sendError as Error).message);
    return { ok: false, message: "No pudimos mandarte el código. Probá de nuevo en unos minutos." };
  }
  return { ok: true };
}

export type Verification =
  | { ok: true; status: "active" | "pending_domain" }
  | { ok: false; message: string };

export async function verifyAffiliationCode(code: string): Promise<Verification> {
  const supabase = await createServerSupabase();
  const { data: rows, error } = await supabase.rpc("verify_affiliation_code", { p_code: code });
  const data = rows as { status: string }[] | null;
  if (error) {
    console.error("[acreditación] verify_affiliation_code:", error.message);
    return { ok: false, message: verificationMessage("") };
  }
  const status = data?.[0]?.status ?? "";
  if (status === "active" || status === "pending_domain") return { ok: true, status };
  return { ok: false, message: verificationMessage(status) };
}

export async function setAffiliationCampus(affiliationId: string, campusId: string): Promise<Result> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("set_affiliation_campus", {
    p_affiliation_id: affiliationId,
    p_campus_id: campusId,
  });
  if (error) {
    console.error("[acreditación] set_affiliation_campus:", error.message);
    return { ok: false, message: "No pudimos guardar la sede. Elegí una de la lista." };
  }
  return { ok: true };
}

export async function submitDomainRequest(universityName: string, campusName?: string): Promise<Result> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("submit_domain_request", {
    p_university_name: universityName,
    p_campus_name: campusName ?? null,
  });
  if (error) {
    console.error("[acreditación] submit_domain_request:", error.message);
    return { ok: false, message: "No pudimos enviar el pedido. Probá de nuevo." };
  }
  return { ok: true };
}

export type CampusOption = { id: string; name: string };

/** Sedes activas de una institución, para elegir la propia. */
export async function listCampuses(institutionId: string): Promise<CampusOption[]> {
  const supabase = await createServerSupabase();
  const { data } = await supabase
    .from("campuses")
    .select("id, name")
    .eq("institution_id", institutionId)
    .order("name");
  return data ?? [];
}

export type InstitutionChoice = { id: string; label: string; campuses: CampusOption[] };

/** Universidades activas con sus sedes, para acreditarse con una constancia. */
export async function listInstitutionChoices(): Promise<InstitutionChoice[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("institutions")
    .select("id, name, short_name, campuses(id, name, status)")
    .eq("status", "active")
    .order("name")
    .returns<{ id: string; name: string; short_name: string | null; campuses: { id: string; name: string; status: string }[] }[]>();
  if (error) console.error("[acreditación] institutions:", error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    label: row.short_name && row.short_name !== row.name ? `${row.name} (${row.short_name})` : row.name,
    campuses: row.campuses
      .filter((campus) => campus.status === "active")
      .map((campus) => ({ id: campus.id, name: campus.name }))
      .sort((a, b) => a.name.localeCompare(b.name, "es")),
  }));
}

export async function updateProfile(userId: string, displayName: string, roleType: string): Promise<Result> {
  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: displayName, role_type: roleType })
    .eq("id", userId);
  if (error) {
    console.error("[perfil] update:", error.message);
    return { ok: false, message: "No pudimos guardar tu perfil. Probá de nuevo." };
  }
  return { ok: true };
}
