import { describe, expect, it } from "vitest";

import {
  DOCUMENT_MAX_BYTES,
  detectDocumentType,
  documentErrorMessage,
  documentFileProblem,
  documentRequestSchema,
  documentReviewSchema,
  formatFileSize,
} from "./documents";

const bytes = (...values: number[]) => new Uint8Array([...values, 0, 0, 0, 0]);

describe("detectDocumentType", () => {
  it("reconoce PDF, JPG y PNG por sus primeros bytes", () => {
    expect(detectDocumentType(new TextEncoder().encode("%PDF-1.7\n"))).toBe("application/pdf");
    expect(detectDocumentType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(detectDocumentType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
  });

  it("no se deja engañar por un archivo con otra extensión", () => {
    expect(detectDocumentType(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(detectDocumentType(new TextEncoder().encode("%PD"))).toBeNull();
    expect(detectDocumentType(new Uint8Array())).toBeNull();
  });
});

describe("documentFileProblem", () => {
  it("pide archivo, un tamaño máximo y un tipo aceptado", () => {
    expect(documentFileProblem(0, null)).toMatch(/Elegí el archivo/);
    expect(documentFileProblem(DOCUMENT_MAX_BYTES + 1, "application/pdf")).toMatch(/más de 4 MB/);
    expect(documentFileProblem(1000, null)).toMatch(/PDF o una foto/);
    expect(documentFileProblem(DOCUMENT_MAX_BYTES, "image/png")).toBeNull();
  });
});

describe("documentRequestSchema", () => {
  const id = "3f1c2a8e-5b7d-4c9e-8a1f-2b3c4d5e6f70";
  it("la sede es opcional", () => {
    expect(documentRequestSchema.parse({ institutionId: id, campusId: "" })).toEqual({ institutionId: id, campusId: null });
    expect(documentRequestSchema.parse({ institutionId: id, campusId: id })).toEqual({ institutionId: id, campusId: id });
  });
  it("rechaza ids inválidos", () => {
    expect(documentRequestSchema.safeParse({ institutionId: "", campusId: "" }).success).toBe(false);
    expect(documentRequestSchema.safeParse({ institutionId: id, campusId: "x" }).success).toBe(false);
  });
});

describe("documentReviewSchema", () => {
  const id = "3f1c2a8e-5b7d-4c9e-8a1f-2b3c4d5e6f70";
  it("aprobar no pide mensaje; rechazar sí", () => {
    expect(documentReviewSchema.safeParse({ id, decision: "approve", note: "" }).success).toBe(true);
    const reject = documentReviewSchema.safeParse({ id, decision: "reject", note: "no" });
    expect(reject.success).toBe(false);
    expect(reject.error?.issues[0]?.message).toMatch(/por qué/);
    expect(documentReviewSchema.safeParse({ id, decision: "reject", note: "No se ve tu nombre" }).success).toBe(true);
    expect(documentReviewSchema.safeParse({ id, decision: "reject", note: "x".repeat(301) }).success).toBe(false);
  });
});

describe("documentErrorMessage", () => {
  it("traduce los errores de la base", () => {
    expect(documentErrorMessage("duplicate_document")).toMatch(/otra cuenta/);
    expect(documentErrorMessage("already_pending")).toMatch(/en revisión/);
    expect(documentErrorMessage("reason_too_long")).toMatch(/300/);
    expect(documentErrorMessage("algo raro")).toMatch(/No pudimos/);
  });
});

describe("formatFileSize", () => {
  it("en KB o MB, con coma decimal", () => {
    expect(formatFileSize(300)).toBe("1 KB");
    expect(formatFileSize(250 * 1024)).toBe("250 KB");
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe("2,5 MB");
  });
});
