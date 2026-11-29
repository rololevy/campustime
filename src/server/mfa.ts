import "server-only";

import { createServerSupabase } from "@/lib/supabase/server";

export type Aal = "aal1" | "aal2";

/** Nivel de la sesión según el JWT validado: aal2 = segundo paso verificado. */
export async function getSessionAal(): Promise<Aal | null> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const aal = data?.claims?.aal;
  return aal === "aal2" ? "aal2" : data?.claims?.sub ? "aal1" : null;
}

/** El factor TOTP ya verificado de la persona (el que se usa para ingresar), si tiene. */
export async function getVerifiedTotpFactor(): Promise<{ id: string; friendlyName: string | null } | null> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) console.error("[mfa] listFactors:", error.message);
  const factor = data?.totp.find((f) => f.status === "verified");
  return factor ? { id: factor.id, friendlyName: factor.friendly_name ?? null } : null;
}

export type Enrollment = { factorId: string; qrCode: string; secret: string };

/**
 * Empieza a configurar una app autenticadora. Borra antes los intentos sin
 * terminar (si no, Supabase rechaza el nombre repetido).
 */
export async function startTotpEnrollment(): Promise<{ ok: true; enrollment: Enrollment } | { ok: false; message: string }> {
  const supabase = await createServerSupabase();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const factor of factors?.all ?? []) {
    if (factor.factor_type === "totp" && factor.status !== "verified") {
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: "CampusTime",
    friendlyName: `CampusTime ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error || !data) {
    console.error("[mfa] enroll:", error?.message);
    return { ok: false, message: "No pudimos empezar la configuración. Probá de nuevo." };
  }
  return { ok: true, enrollment: { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret } };
}

/** Verifica un código de 6 dígitos: confirma el factor nuevo o sube la sesión a aal2. */
export async function verifyTotpCode(factorId: string, code: string): Promise<{ ok: boolean; message?: string }> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) {
    console.error("[mfa] verify:", error.message);
    const expired = /expired|invalid/i.test(error.message);
    return { ok: false, message: expired ? "El código no es correcto o ya venció. Probá con el que muestra ahora tu app." : "No pudimos verificar el código." };
  }
  return { ok: true };
}
