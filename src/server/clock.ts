import "server-only";

import { connection } from "next/server";

/** Hora actual de la request (nunca de un prerender cacheado). */
export async function requestTime(): Promise<Date> {
  await connection();
  return new Date();
}
