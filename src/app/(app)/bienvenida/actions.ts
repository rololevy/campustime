"use server";

import { redirect } from "next/navigation";

import { siteConfig } from "@/config/site";
import { createServerSupabase } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/validation/auth";
import { getSessionUserId } from "@/server/auth";

import type { ActionState } from "../inicio/actions";

export async function acceptTermsAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await getSessionUserId())) return { status: "error", message: "Tu sesión venció. Volvé a ingresar." };
  if (formData.get("adult") !== "on" || formData.get("accept") !== "on") {
    return { status: "error", message: "Para usar CampusTime tenés que confirmar las dos casillas." };
  }
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("accept_terms", { p_version: siteConfig.legalVersion });
  if (error) {
    console.error("[legales] accept_terms:", error.message);
    return { status: "error", message: "No pudimos guardar tu aceptación. Probá de nuevo." };
  }
  redirect(safeNextPath(formData.get("next")));
}
