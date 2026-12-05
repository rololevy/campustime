import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Archivos privados (hoy, Supabase Storage). Solo el servidor los usa, con la
 * clave secreta: los buckets no tienen políticas para nadie más. Si algún día
 * cambia el proveedor, se cambia acá.
 */

export async function uploadPrivateFile(bucket: string, path: string, body: Uint8Array, contentType: string): Promise<void> {
  const { error } = await createAdminClient().storage.from(bucket).upload(path, body, { contentType, upsert: false });
  if (error) throw new Error(`No se pudo subir ${bucket}/${path}: ${error.message}`);
}

export async function removePrivateFiles(bucket: string, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await createAdminClient().storage.from(bucket).remove(paths);
  if (error) throw new Error(`No se pudieron borrar ${paths.length} archivos de ${bucket}: ${error.message}`);
}

/** Link temporal para ver un archivo privado. */
export async function privateFileUrl(bucket: string, path: string, seconds: number): Promise<string | null> {
  const { data, error } = await createAdminClient().storage.from(bucket).createSignedUrl(path, seconds);
  if (error) {
    console.error(`[storage] link de ${bucket}:`, error.message);
    return null;
  }
  return data.signedUrl;
}
