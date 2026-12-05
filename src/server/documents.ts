import "server-only";

import { createHash } from "node:crypto";

import {
  DOCUMENT_BUCKET,
  DOCUMENT_LINK_MINUTES,
  detectDocumentType,
  documentErrorMessage,
  documentFileProblem,
  type DocumentStatus,
  type DocumentType,
} from "@/lib/documents";
import { reportError } from "@/lib/observability/report";
import { privateFileUrl, removePrivateFiles, uploadPrivateFile } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { MemberRole } from "@/lib/validation/waitlist";

type Result<T = undefined> = { ok: true; value: T } | { ok: false; message: string };

// --- La persona ------------------------------------------------------------------------

/**
 * Valida el archivo, registra el pedido con la sesión de la persona (la base
 * decide si puede pedirlo) y recién ahí lo sube al bucket privado.
 */
export async function requestDocumentVerification(file: File, institutionId: string, campusId: string | null): Promise<Result> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectDocumentType(bytes);
  const problem = documentFileProblem(bytes.byteLength, type);
  if (problem) return { ok: false, message: problem };

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("request_document_verification", {
    p_institution_id: institutionId,
    p_campus_id: campusId,
    p_file_type: type,
    p_file_size: bytes.byteLength,
    p_file_sha256: createHash("sha256").update(bytes).digest("hex"),
  });
  const row = (data as { id: string; file_path: string }[] | null)?.[0];
  if (error || !row) {
    if (error) console.error("[constancias] request_document_verification:", error.message);
    return { ok: false, message: documentErrorMessage(error?.message) };
  }

  try {
    await uploadPrivateFile(DOCUMENT_BUCKET, row.file_path, bytes, type as DocumentType);
  } catch (uploadError) {
    reportError("constancia-subida", uploadError, { requestId: row.id });
    // El pedido no sirve sin el archivo: se cancela (no queda nada para revisar).
    await supabase.rpc("cancel_document_request", { p_id: row.id });
    return { ok: false, message: "No pudimos subir el archivo. Probá de nuevo en unos minutos." };
  }
  return { ok: true, value: undefined };
}

export async function cancelMyDocumentRequest(id: string): Promise<Result> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("cancel_document_request", { p_id: id });
  if (error) {
    console.error("[constancias] cancel_document_request:", error.message);
    return { ok: false, message: documentErrorMessage(error.message) };
  }
  return { ok: true, value: undefined };
}

export type MyDocumentRequest = {
  id: string;
  institution: string;
  campus: string | null;
  status: DocumentStatus;
  note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export async function listMyDocumentRequests(): Promise<MyDocumentRequest[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("my_document_requests");
  if (error) console.error("[constancias] my_document_requests:", error.message);
  return (data as MyDocumentRequest[] | null) ?? [];
}

// --- El equipo -----------------------------------------------------------------------

export type AdminDocumentRequest = {
  id: string;
  user_id: string | null;
  display_name: string;
  role_type: MemberRole | null;
  institution: string;
  campus: string | null;
  file_type: DocumentType;
  file_size: number;
  status: DocumentStatus;
  note: string | null;
  created_at: string;
  reviewed_at: string | null;
  earlier_requests: number;
  /** Link temporal al archivo (solo si todavía existe). */
  file_url: string | null;
};

/** Pedidos por estado. La base exige admin con el segundo paso; recién ahí se firman los links. */
export async function listDocumentRequests(status: DocumentStatus): Promise<AdminDocumentRequest[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("admin_list_document_requests", { p_status: status, p_limit: 100 });
  if (error) {
    console.error("[constancias] admin_list_document_requests:", error.message);
    return [];
  }
  const rows = (data as (Omit<AdminDocumentRequest, "file_url"> & { file_path: string | null })[] | null) ?? [];
  return Promise.all(
    rows.map(async ({ file_path, ...row }) => ({
      ...row,
      file_url: file_path ? await privateFileUrl(DOCUMENT_BUCKET, file_path, DOCUMENT_LINK_MINUTES * 60) : null,
    })),
  );
}

export type DocumentReview = { user_id: string; approved: boolean; institution: string; note: string | null };

export async function reviewDocumentRequest(id: string, approve: boolean, note: string): Promise<Result<DocumentReview>> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("admin_review_document_request", { p_id: id, p_approve: approve, p_note: note || null });
  if (error) {
    console.error("[constancias] admin_review_document_request:", error.message);
    return { ok: false, message: documentErrorMessage(error.message) };
  }
  return { ok: true, value: data as DocumentReview };
}

// --- Limpieza -----------------------------------------------------------------------

/**
 * Borra del bucket los archivos de pedidos ya decididos, cancelados o vencidos,
 * y lo anota en la base. Corre después de cada revisión o cancelación y cada vez
 * que se abre el panel. Nunca tira: si falla, queda para la próxima.
 */
export async function sweepDocumentFiles(): Promise<number> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("document_files_to_delete", { p_limit: 100 });
    if (error) throw new Error(error.message);
    const rows = (data as { id: string; file_path: string }[] | null) ?? [];
    if (rows.length === 0) return 0;
    await removePrivateFiles(DOCUMENT_BUCKET, rows.map((row) => row.file_path));
    const marked = await admin.rpc("mark_document_files_deleted", { p_ids: rows.map((row) => row.id) });
    if (marked.error) throw new Error(marked.error.message);
    return rows.length;
  } catch (error) {
    reportError("constancia-limpieza", error);
    return 0;
  }
}
