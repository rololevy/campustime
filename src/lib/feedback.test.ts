import { describe, expect, it } from "vitest";

import { feedbackErrorMessage, feedbackSchema, safeFeedbackPage } from "./feedback";

describe("pantalla del comentario", () => {
  it("guarda solo la ruta, sin parámetros", () => {
    expect(safeFeedbackPage("/buscar")).toBe("/buscar");
    expect(safeFeedbackPage("/personas/2acbfd75-78ec-47e8-a644-8900fcd0c691")).toBe("/personas/2acbfd75-78ec-47e8-a644-8900fcd0c691");
    expect(safeFeedbackPage("/ingresar?code=123456")).toBe("/ingresar");
    expect(safeFeedbackPage("/historial#movimientos")).toBe("/historial");
  });

  it("descarta lo que no es una ruta de la app", () => {
    expect(safeFeedbackPage("https://otro.sitio/x")).toBeUndefined();
    expect(safeFeedbackPage("//otro.sitio/x")).toBeUndefined();
    expect(safeFeedbackPage("/<script>")).toBeUndefined();
    expect(safeFeedbackPage(null)).toBeUndefined();
    expect(safeFeedbackPage(`/${"a".repeat(250)}`)).toBeUndefined();
  });
});

describe("formulario de comentarios", () => {
  it("valida tipo y largo", () => {
    expect(feedbackSchema.safeParse({ kind: "idea", body: "  Modo oscuro  ", page: "/inicio?x=1" }).data).toEqual({
      kind: "idea",
      body: "Modo oscuro",
      page: "/inicio",
    });
    expect(feedbackSchema.safeParse({ kind: "otro", body: "Hola equipo" }).success).toBe(false);
    expect(feedbackSchema.safeParse({ kind: "idea", body: "hola" }).error?.issues[0]?.message).toContain("al menos 5");
  });

  it("traduce los errores de la base", () => {
    expect(feedbackErrorMessage("rate_limited")).toContain("muchos comentarios");
    expect(feedbackErrorMessage("algo raro")).toBe("No pudimos mandar tu comentario. Probá de nuevo.");
  });
});
