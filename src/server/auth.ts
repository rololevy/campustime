import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";

import { siteConfig } from "@/config/site";

import { createServerSupabase } from "@/lib/supabase/server";
import type { MemberRole } from "@/lib/validation/waitlist";

export type Affiliation = {
  id: string;
  status: "pending_domain" | "active" | "revoked";
  /** Con constancia ("document") no hay email institucional. */
  method: "email" | "document";
  email: string | null;
  institutionId: string | null;
  institution: string | null;
  campusId: string | null;
  campus: string | null;
  campusLocked: boolean;
};

export type CurrentUser = {
  id: string;
  email: string | null;
  displayName: string;
  roleType: MemberRole | null;
  /** Versión de los Términos y la Política de privacidad que aceptó (null si nunca). */
  termsVersion: string | null;
  affiliations: Affiliation[];
};

type AffiliationRow = {
  id: string;
  status: Affiliation["status"];
  method: Affiliation["method"];
  email: string | null;
  institution_id: string | null;
  campus_id: string | null;
  campus_locked: boolean;
  institutions: { name: string; short_name: string | null } | null;
  campuses: { name: string; short_name: string | null } | null;
};

/**
 * Persona con sesión, o `null`. Valida el JWT (getClaims) en vez de confiar en
 * la cookie. Lee la sesión: llamala dentro de un <Suspense>.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  // Validar el JWT compara su vencimiento con Date.now(): eso solo puede pasar en
  // cada request, nunca en un prerender.
  await connection();
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;

  const [profile, affiliations] = await Promise.all([
    supabase.from("profiles").select("display_name, role_type, terms_version").eq("id", claims.sub).maybeSingle(),
    supabase
      .from("affiliations")
      .select(
        "id, status, method, email, institution_id, campus_id, campus_locked, institutions(name, short_name), campuses(name, short_name)",
      )
      .eq("user_id", claims.sub)
      .neq("status", "revoked")
      .order("created_at")
      .returns<AffiliationRow[]>(),
  ]);

  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    displayName: profile.data?.display_name ?? "",
    roleType: (profile.data?.role_type as MemberRole | null) ?? null,
    termsVersion: (profile.data?.terms_version as string | null) ?? null,
    affiliations: (affiliations.data ?? []).map((row) => ({
      id: row.id,
      status: row.status,
      method: row.method,
      email: row.email,
      institutionId: row.institution_id,
      institution: row.institutions?.short_name ?? row.institutions?.name ?? null,
      campusId: row.campus_id,
      campus: row.campuses?.short_name ?? row.campuses?.name ?? null,
      campusLocked: row.campus_locked,
    })),
  };
}

/**
 * Para las páginas de la app: sin sesión, al login; sin haber aceptado la
 * versión vigente de los Términos y la Política de privacidad, a /bienvenida.
 * `path` es a dónde volver después.
 */
export async function requireMember(path: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/ingresar?next=${encodeURIComponent(path)}`);
  if (user.termsVersion !== siteConfig.legalVersion) redirect(`/bienvenida?next=${encodeURIComponent(path)}`);
  return user;
}

/** Id de la persona con sesión (validando el JWT), o `null`. Para Server Actions. */
export async function getSessionUserId(): Promise<string | null> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ?? null;
}

/**
 * Si la persona entró con un email institucional confirmado, la acredita.
 * No falla el login si algo sale mal: la acreditación se puede repetir después.
 */
export async function accreditWithLoginEmail(): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("accredit_login_email");
  if (error) console.error("[auth] accredit_login_email:", error.code, error.message);
}
