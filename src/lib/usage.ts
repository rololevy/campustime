/** Cupos del plan gratuito de Supabase y los disparadores del plan (sección 10). */

const MB = 1024 * 1024;

export type UsageLevel = "ok" | "warn" | "over";

export const FREE_PLAN = {
  database: { limit: 500 * MB, warn: 400 * MB },
  storage: { limit: 1024 * MB, warn: 800 * MB },
  active: { limit: 50_000, warn: 40_000 },
} as const;

export function usageLevel(value: number, quota: { limit: number; warn: number }): UsageLevel {
  if (value >= quota.limit) return "over";
  if (value >= quota.warn) return "warn";
  return "ok";
}

export function formatBytes(bytes: number): string {
  if (bytes < MB) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * MB) return `${(bytes / MB).toLocaleString("es-AR", { maximumFractionDigits: 1 })} MB`;
  return `${(bytes / (1024 * MB)).toLocaleString("es-AR", { maximumFractionDigits: 2 })} GB`;
}

/** Porcentaje del cupo, entre 0 y 100 (para la barra). */
export function usagePercent(value: number, limit: number): number {
  return Math.min(100, Math.max(0, Math.round((value / limit) * 100)));
}

/** Referencia del proyecto de Supabase a partir de su URL (para el link al panel de uso). */
export function supabaseProjectRef(url: string | undefined): string | null {
  const match = url ? /^https:\/\/([a-z0-9]{20})\.supabase\.co/.exec(url) : null;
  return match ? match[1] : null;
}
