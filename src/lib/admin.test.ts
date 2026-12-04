import { describe, expect, it } from "vitest";

import { actionLabel, adminErrorMessage, domainDecisionSchema, resolveReportSchema, safeAdminNext, settleDisputeSchema, suspensionSchema } from "./admin";

const id = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("validaciones del panel", () => {
  it("reportes y disputas", () => {
    expect(resolveReportSchema.parse({ reportId: id, decision: "suspend", note: "  Capturas  " })).toEqual({ reportId: id, decision: "suspend", note: "Capturas" });
    expect(resolveReportSchema.safeParse({ reportId: id, decision: "borrar" }).success).toBe(false);
    expect(settleDisputeSchema.parse({ sessionId: id, decision: "refund" }).note).toBe("");
    expect(suspensionSchema.parse({ userId: id, suspended: "false" }).suspended).toBe(false);
  });

  it("dominios: aprobar exige universidad; la sede es opcional", () => {
    expect(domainDecisionSchema.parse({ decision: "approve", domain: " Alumnos.Nueva.edu.ar ", institutionId: id, campusId: "" })).toEqual({
      decision: "approve",
      domain: "alumnos.nueva.edu.ar",
      institutionId: id,
      campusId: undefined,
    });
    expect(domainDecisionSchema.safeParse({ decision: "approve", domain: "nueva.edu.ar", institutionId: "" }).success).toBe(false);
    expect(domainDecisionSchema.parse({ decision: "reject", domain: "otra.edu.ar" })).toEqual({ decision: "reject", domain: "otra.edu.ar", note: "" });
  });

  it("textos y errores", () => {
    expect(actionLabel("user_suspended")).toBe("Suspendió una cuenta");
    expect(actionLabel("algo_nuevo")).toBe("algo_nuevo");
    expect(adminErrorMessage("forbidden")).toBe("No tenés permiso para hacer esto.");
    expect(adminErrorMessage("x")).toBe("No se pudo completar la acción. Probá de nuevo.");
    expect(adminErrorMessage("note_too_long")).toBe("Usá como máximo 1000 caracteres.");
    expect(adminErrorMessage("too_long")).toBe("Usá como máximo 2000 caracteres.");
  });
});

describe("safeAdminNext", () => {
  it("solo vuelve a rutas del panel", () => {
    expect(safeAdminNext("/admin/reportes")).toBe("/admin/reportes");
    expect(safeAdminNext("/admin")).toBe("/admin");
    expect(safeAdminNext("/admin/seguridad")).toBe("/admin");
    expect(safeAdminNext("https://evil.example")).toBe("/admin");
    expect(safeAdminNext("//evil.example")).toBe("/admin");
    expect(safeAdminNext("/admin/../inicio")).toBe("/admin");
    expect(safeAdminNext(undefined)).toBe("/admin");
  });
});
