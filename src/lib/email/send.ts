import "server-only";

import { siteConfig } from "@/config/site";
import { getEmailConfig } from "@/lib/env";

export type Email = { to: string; subject: string; html: string; text: string };

const SENDER = { name: siteConfig.name, email: "no-responder@campustime.com.ar" };

/** Envía un email transaccional con la API de Brevo. */
export async function sendEmail(email: Email): Promise<void> {
  const config = getEmailConfig();
  if (config.mode === "log") {
    console.info(`[email:log] Para ${email.to} · ${email.subject}\n${email.text}`);
    return;
  }

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": config.apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: SENDER,
      replyTo: { email: siteConfig.contactEmail, name: siteConfig.name },
      to: [{ email: email.to }],
      subject: email.subject,
      htmlContent: email.html,
      textContent: email.text,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`Brevo respondió ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }
}
