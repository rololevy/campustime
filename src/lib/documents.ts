import * as z from "zod";

/** Constancias: qué se acepta y cómo se muestra. Lo usan el servidor, el panel y el navegador. */

export const DOCUMENT_MAX_BYTES = 4 * 1024 * 1024;
export const DOCUMENT_BUCKET = "constancias";
/** Minutos que dura el link para ver la constancia desde el panel. */
export const DOCUMENT_LINK_MINUTES = 10;

export const DOCUMENT_TYPES = {
  "application/pdf": "PDF",
  "image/jpeg": "JPG",
  "image/png": "PNG",
} as const;
export type DocumentType = keyof typeof DOCUMENT_TYPES;

export const DOCUMENT_STATUSES = {
  pending: "En revisión",
  approved: "Aprobada",
  rejected: "Rechazada",
  cancelled: "Cancelada",
  expired: "Vencida",
} as const;
export type DocumentStatus = keyof typeof DOCUMENT_STATUSES;

/**
 * El tipo real del archivo según sus primeros bytes. El nombre y el tipo que
 * manda el navegador no alcanzan: cualquiera los puede cambiar.
 */
export function detectDocumentType(bytes: Uint8Array): DocumentType | null {
  const starts = (...signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf"; // %PDF-
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  return null;
}

/** Problema con el archivo, o null si se puede subir. */
export function documentFileProblem(size: number, type: DocumentType | null): string | null {
  if (size === 0) return "Elegí el archivo de tu constancia.";
  if (size > DOCUMENT_MAX_BYTES) return "El archivo pesa más de 4 MB. Probá con una foto más chica o un PDF.";
  if (!type) return "Subí un PDF o una foto (JPG o PNG).";
  return null;
}

export const documentRequestSchema = z.object({
  institutionId: z.uuid({ error: "Elegí tu universidad." }),
  campusId: z
    .string()
    .optional()
    .transform((value) => (value ? value : null))
    .pipe(z.uuid({ error: "Elegí una sede de la lista." }).nullable()),
});

export const documentReviewSchema = z
  .object({
    id: z.uuid(),
    decision: z.enum(["approve", "reject"], { error: "Elegí qué hacer." }),
    note: z.string().trim().max(300, { error: "Usá como máximo 300 caracteres." }).optional().default(""),
  })
  .refine((value) => value.decision === "approve" || value.note.length >= 5, {
    error: "Para rechazar, contale a la persona por qué (al menos 5 caracteres).",
    path: ["note"],
  });

const ERRORS: Record<string, string> = {
  already_accredited: "Ya estás acreditado o acreditada.",
  already_pending: "Ya tenés una constancia en revisión.",
  rate_limited: "Ya mandaste varias constancias este mes. Escribinos si necesitás ayuda.",
  invalid_institution: "Elegí tu universidad de la lista.",
  invalid_campus: "Elegí una sede de la lista.",
  invalid_file: "Subí un PDF o una foto (JPG o PNG) de hasta 4 MB.",
  duplicate_document: "Esa constancia ya se usó en otra cuenta. Si es un error, escribinos.",
  reason_required: "Para rechazar, contale a la persona por qué (al menos 5 caracteres).",
  reason_too_long: "Usá como máximo 300 caracteres.",
  invalid_state: "Ese pedido ya no está pendiente.",
  invalid_target: "No podés revisar tu propio pedido.",
  not_found: "No encontramos ese pedido.",
  mfa_required: "Confirmá tu código de la app autenticadora para seguir.",
  forbidden: "No tenés permiso para hacer esto.",
  not_authenticated: "Tu sesión venció. Volvé a ingresar.",
};

export function documentErrorMessage(dbMessage: string | undefined): string {
  const code = Object.keys(ERRORS).find((key) => dbMessage?.includes(key));
  return code ? ERRORS[code] : "No pudimos guardar el pedido. Probá de nuevo.";
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
