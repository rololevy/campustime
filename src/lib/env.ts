import "server-only";

import { siteConfig } from "@/config/site";

/**
 * Variables de entorno del servidor. Se leen en cada llamada (no al cargar el
 * módulo) para que una misma imagen Docker sirva en varios entornos.
 */

class MissingEnvError extends Error {
  constructor(name: string) {
    super(`Falta la variable de entorno ${name}. Revisá .env.example.`);
    this.name = "MissingEnvError";
  }
}

function required(name: string, value: string | undefined): string {
  if (!value) throw new MissingEnvError(name);
  return value;
}

export function getSupabaseAdminEnv() {
  return {
    // Next.js fija las variables NEXT_PUBLIC_* durante el build, también en el
    // servidor. SUPABASE_URL se lee en runtime y permite reutilizar una imagen.
    url: required("SUPABASE_URL", process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL),
    // Clave secreta nueva (sb_secret_…) o service_role legacy. Saltea RLS: solo servidor.
    secretKey: required("SUPABASE_SECRET_KEY", process.env.SUPABASE_SECRET_KEY),
  };
}

/**
 * Envío de emails. `EMAIL_DELIVERY=log` (solo para pruebas locales) imprime el
 * email en la consola en vez de enviarlo; nunca se configura en Vercel.
 */
export function getEmailConfig(): { mode: "brevo"; apiKey: string } | { mode: "log" } {
  if (process.env.EMAIL_DELIVERY === "log") return { mode: "log" };
  return { mode: "brevo", apiKey: required("BREVO_API_KEY", process.env.BREVO_API_KEY) };
}

/** Devuelve la clave secreta de Turnstile, o `null` si no está configurado. */
export function getTurnstileSecret(): string | null {
  return process.env.TURNSTILE_SECRET_KEY || null;
}

/** Secreto con el que Vercel llama a los cron jobs, o `null` si no está configurado (entonces no corren). */
export function getCronSecret(): string | null {
  return process.env.CRON_SECRET || null;
}

/**
 * Claves VAPID de las notificaciones push (se generan con
 * `npx web-push generate-vapid-keys`). Sin las dos, las notificaciones quedan
 * apagadas: la app no ofrece activarlas y el servidor no manda nada.
 */
export function getPushConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: process.env.VAPID_SUBJECT || `mailto:${siteConfig.contactEmail}` };
}
