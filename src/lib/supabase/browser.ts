import { createBrowserClient } from "@supabase/ssr";

/**
 * Cliente de Supabase en el navegador. Se usa SOLO para Realtime en el chat:
 * todo lo demás pasa por el servidor. La configuración llega como prop desde
 * el servidor (se lee en runtime), así funciona igual en Vercel y en Docker.
 */
export function createBrowserSupabase(config: { url: string; publishableKey: string }) {
  return createBrowserClient(config.url, config.publishableKey);
}
