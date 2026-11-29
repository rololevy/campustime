import { createServerSupabase } from "@/lib/supabase/server";

/**
 * Descarga de todos los datos de la persona (derecho de acceso, Ley 25.326).
 * Usa la sesión de la persona: la base solo devuelve lo propio.
 */
export async function GET() {
  const supabase = await createServerSupabase();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return new Response("Ingresá para descargar tus datos.", { status: 401 });

  const { data, error } = await supabase.rpc("export_my_data");
  if (error) {
    console.error("[cuenta] export_my_data:", error.message);
    return new Response("No pudimos preparar tus datos. Probá de nuevo.", { status: 500 });
  }

  const date = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="campustime-mis-datos-${date}.json"`,
      "cache-control": "no-store",
    },
  });
}
