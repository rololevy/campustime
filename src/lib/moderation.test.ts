import { describe, expect, it } from "vitest";

import { chatErrorMessage } from "./chat";
import { donationErrorMessage } from "./donations";
import { BLOCKED_MESSAGE, reportErrorMessage, reportSchema } from "./moderation";
import { sessionErrorMessage } from "./sessions";

const person = "0f8fad5b-d9cb-469f-a165-70867728950e";
const message = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("reportSchema", () => {
  it("acepta reportes de perfil, mensaje o reseña", () => {
    expect(reportSchema.parse({ reportedId: person, context: "profile", reason: "spam" })).toEqual({
      reportedId: person,
      context: "profile",
      reason: "spam",
      details: "",
      alsoBlock: false,
    });
    expect(reportSchema.parse({ reportedId: person, context: "message", contextId: message, reason: "harassment", alsoBlock: true }).alsoBlock).toBe(true);
  });

  it("pide detalles para 'otro motivo' y que el contexto sea coherente", () => {
    expect(reportSchema.safeParse({ reportedId: person, context: "profile", reason: "other", details: "  " }).success).toBe(false);
    expect(reportSchema.safeParse({ reportedId: person, context: "profile", reason: "other", details: "Me escribe a cualquier hora" }).success).toBe(true);
    expect(reportSchema.safeParse({ reportedId: person, context: "message", reason: "spam" }).success).toBe(false);
    expect(reportSchema.safeParse({ reportedId: person, context: "profile", contextId: message, reason: "spam" }).success).toBe(false);
    expect(reportSchema.safeParse({ reportedId: person, context: "profile", reason: "insultos" }).success).toBe(false);
  });
});

describe("mensajes de error", () => {
  it("traduce los errores de reporte", () => {
    expect(reportErrorMessage("already_reported")).toContain("Ya lo reportaste");
    expect(reportErrorMessage("x")).toBe("No pudimos enviar el reporte. Probá de nuevo.");
  });

  it("un bloqueo da el mismo mensaje neutro en pedidos, chat y regalos", () => {
    expect(sessionErrorMessage("blocked")).toBe(BLOCKED_MESSAGE);
    expect(chatErrorMessage("blocked")).toBe(BLOCKED_MESSAGE);
    expect(donationErrorMessage("blocked")).toBe(BLOCKED_MESSAGE);
  });
});
