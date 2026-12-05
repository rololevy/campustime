import { connection } from "next/server";

import { isCronAuthorized } from "@/lib/cron";
import { getCronSecret } from "@/lib/env";
import { reportError } from "@/lib/observability/report";
import { sendTomorrowReminders } from "@/server/reminders";

export const maxDuration = 60;

/**
 * Cron diario de Vercel (ver vercel.json): recordatorio de las clases de
 * mañana. Solo responde a quien trae el CRON_SECRET; sin él configurado, no
 * corre.
 */
export async function GET(request: Request) {
  await connection();
  const headers = { "cache-control": "no-store" };
  const secret = getCronSecret();
  if (!secret) return Response.json({ status: "disabled" }, { status: 503, headers });
  if (!isCronAuthorized(request.headers.get("authorization"), secret)) {
    return Response.json({ status: "unauthorized" }, { status: 401, headers });
  }

  try {
    const run = await sendTomorrowReminders();
    return Response.json({ status: "ok", ...run }, { headers });
  } catch (error) {
    reportError("recordatorios", error);
    return Response.json({ status: "error" }, { status: 500, headers });
  }
}
