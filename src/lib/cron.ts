import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Vercel llama a los cron jobs con `Authorization: Bearer <CRON_SECRET>`. Sin
 * secreto configurado, nadie pasa. La comparación no filtra el secreto por
 * tiempo de respuesta (se comparan hashes de igual largo).
 */
export function isCronAuthorized(header: string | null, secret: string | null): boolean {
  if (!secret || !header) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
