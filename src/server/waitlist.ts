import "server-only";

import { siteConfig } from "@/config/site";
import { waitlistInvitationEmail } from "@/lib/email/session-templates";
import { sendEmail } from "@/lib/email/send";
import { reportError } from "@/lib/observability/report";
import { createAdminClient } from "@/lib/supabase/admin";
import type { WaitlistInput } from "@/lib/validation/waitlist";

import { claimWaitlistInvites, releaseWaitlistInvites } from "./admin";

/**
 * Anota a una persona en la lista de espera. La función SQL detecta la
 * institución y la sede por el dominio del email y no hace nada si el email ya
 * estaba anotado.
 */
export async function joinWaitlist(input: WaitlistInput): Promise<void> {
  const supabase = createAdminClient();
  const { error } = await supabase.rpc("join_waitlist", {
    p_email: input.email,
    p_university_name: input.universityName,
    p_consent_version: siteConfig.privacyPolicyVersion,
    p_campus_name: input.campusName ?? null,
    p_role_type: input.roleType ?? null,
    p_wants_to_teach: input.wantsToTeach ?? null,
    p_wants_to_learn: input.wantsToLearn ?? null,
  });
  if (error) throw new Error(`join_waitlist falló (${error.code}): ${error.message}`);
}

/** Emails en paralelo por tanda: rápido sin saturar la API de Brevo. */
const CONCURRENCY = 5;

/**
 * Manda una tanda de invitaciones (solo admin; la base controla el rol y el
 * tope diario). Las que no salen vuelven a quedar pendientes.
 */
export async function sendWaitlistWave(
  count: number,
  institutionId?: string,
): Promise<{ ok: true; sent: number; failed: number } | { ok: false; message: string }> {
  const claimed = await claimWaitlistInvites(count, institutionId);
  if (!claimed.ok) return claimed;

  const invites = claimed.value ?? [];
  const failed: string[] = [];
  for (let start = 0; start < invites.length; start += CONCURRENCY) {
    const batch = invites.slice(start, start + CONCURRENCY);
    const results = await Promise.allSettled(
      batch.map((invite) =>
        sendEmail(waitlistInvitationEmail({ to: invite.email, wantsToTeach: invite.wants_to_teach, wantsToLearn: invite.wants_to_learn })),
      ),
    );
    results.forEach((result, index) => {
      if (result.status === "rejected") {
        failed.push(batch[index].id);
        reportError("waitlist-invite", result.reason, { waitlistEntryId: batch[index].id });
      }
    });
  }

  if (failed.length > 0) {
    const released = await releaseWaitlistInvites(failed);
    if (!released.ok) reportError("waitlist-invite", new Error(`No se pudieron liberar ${failed.length} invitaciones: ${released.message}`));
  }
  return { ok: true, sent: invites.length - failed.length, failed: failed.length };
}
