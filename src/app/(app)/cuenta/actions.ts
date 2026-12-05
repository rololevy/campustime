"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";

import { sendEmail } from "@/lib/email/send";
import { accountDeletedEmail } from "@/lib/email/session-templates";
import { reportError } from "@/lib/observability/report";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { sweepDocumentFiles } from "@/server/documents";

import type { ActionState } from "../inicio/actions";

const DELETE_CONFIRMATION = "BORRAR";

/**
 * Borra la cuenta: primero cancela las clases abiertas (devuelve reservas) con
 * la sesión de la persona, después borra el usuario de Auth (lo demás cae en
 * cascada) y cierra la sesión en este navegador.
 */
export async function deleteAccountAction(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  const email = typeof data?.claims?.email === "string" ? data.claims.email : null;
  if (!userId) return { status: "error", message: "Tu sesión venció. Volvé a ingresar." };

  if (String(formData.get("confirmation") ?? "").trim().toUpperCase() !== DELETE_CONFIRMATION) {
    return { status: "error", message: `Escribí ${DELETE_CONFIRMATION} para confirmar.` };
  }

  const prepared = await supabase.rpc("prepare_account_deletion");
  if (prepared.error) {
    reportError("borrar-cuenta", new Error(prepared.error.message), { userId, paso: "prepare" });
    return { status: "error", message: "No pudimos borrar tu cuenta. Probá de nuevo o escribinos." };
  }

  const { error } = await createAdminClient().auth.admin.deleteUser(userId);
  if (error) {
    reportError("borrar-cuenta", error, { userId, paso: "deleteUser" });
    return { status: "error", message: "No pudimos borrar tu cuenta. Probá de nuevo o escribinos." };
  }

  // El usuario ya no existe: se borran las cookies de sesión de este navegador.
  await supabase.auth.signOut({ scope: "local" });
  // Si había una constancia en revisión, se canceló al borrar la cuenta: se borra su archivo.
  after(() => sweepDocumentFiles());
  if (email) {
    after(async () => {
      try {
        await sendEmail(accountDeletedEmail(email));
      } catch (mailError) {
        reportError("email-borrado", mailError);
      }
    });
  }
  redirect("/cuenta-borrada");
}
