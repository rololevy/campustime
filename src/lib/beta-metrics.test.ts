import { describe, expect, it } from "vitest";

import { betaGoals, weekLabel, type BetaMetrics } from "./beta-metrics";

const empty: BetaMetrics = {
  accredited: 0,
  activated: 0,
  cohort_30d: 0,
  cohort_30d_with_class: 0,
  requests_closed: 0,
  requests_completed: 0,
  requests_answerable: 0,
  requests_answered_24h: 0,
  median_response_hours: null,
  weekly: [],
  by_institution: [],
};

describe("objetivos de la beta", () => {
  it("sin datos no marca nada como cumplido ni atrasado", () => {
    const goals = betaGoals(empty);
    expect(goals.map((g) => g.status)).toEqual(["no_data", "no_data", "no_data", "no_data"]);
    expect(goals.map((g) => g.value)).toEqual(["—", "—", "—", "—"]);
  });

  it("compara cada valor con su meta", () => {
    const goals = betaGoals({
      ...empty,
      accredited: 20,
      activated: 13,
      cohort_30d: 10,
      cohort_30d_with_class: 2,
      requests_closed: 8,
      requests_completed: 4,
      requests_answerable: 8,
      requests_answered_24h: 6,
      median_response_hours: "5.5",
    });
    expect(goals.map((g) => [g.key, g.value, g.status])).toEqual([
      ["activacion", "65%", "met"],
      ["primera-clase", "20%", "behind"],
      ["pedidos-completados", "50%", "met"],
      ["primera-respuesta", "5,5 h", "met"],
    ]);
    expect(goals[0].detail).toBe("13 de 20 personas acreditadas publicaron una habilidad");
    expect(goals[3].detail).toContain("6 de 8 pedidos respondidos");
  });

  it("con muy pocos casos muestra el número pero no evalúa", () => {
    const [activation] = betaGoals({ ...empty, accredited: 3, activated: 1 });
    expect(activation.value).toBe("33%");
    expect(activation.status).toBe("no_data");
  });

  it("la respuesta lenta queda atrasada", () => {
    const response = betaGoals({ ...empty, requests_answerable: 6, requests_answered_24h: 2, median_response_hours: 30 })[3];
    expect(response.status).toBe("behind");
  });

  it("etiqueta de la semana", () => {
    expect(weekLabel("2026-12-07")).toBe("7/12");
  });
});
