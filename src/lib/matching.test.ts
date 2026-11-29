import { describe, expect, it } from "vitest";

import { displayNameOrFallback, joinList, matchReasons, memberSubtitle, skillLabel } from "./matching";

const base = { sameCampus: false, sameInstitution: false, reciprocal: [], hasAvailability: true, sessionsGiven: 0 };

describe("matchReasons", () => {
  it("prefiere 'misma sede' a 'misma universidad'", () => {
    expect(matchReasons({ ...base, sameCampus: true, sameInstitution: true })[0].text).toBe("Misma sede que vos");
    expect(matchReasons({ ...base, sameInstitution: true })[0].text).toBe("Misma universidad que vos");
  });

  it("explica el match recíproco, la experiencia y los horarios", () => {
    const texts = matchReasons({ ...base, reciprocal: ["Inglés I", "Excel"], sessionsGiven: 1, hasAvailability: false }).map((r) => r.text);
    expect(texts).toEqual([
      "Quiere aprender Inglés I y Excel, que vos enseñás",
      "Dio 1 clase",
      "Todavía no cargó horarios",
    ]);
  });
});

describe("textos", () => {
  it("une listas en castellano", () => {
    expect(joinList([])).toBe("");
    expect(joinList(["a"])).toBe("a");
    expect(joinList(["a", "b", "c"])).toBe("a, b y c");
  });

  it("arma el subtítulo y las etiquetas", () => {
    expect(memberSubtitle({ roleType: "estudiante", institution: "UTN", campus: "FRGP" })).toBe("Estudiante · UTN · FRGP");
    expect(memberSubtitle({ roleType: null, institution: "UBA", campus: null })).toBe("UBA");
    expect(skillLabel({ name: "Python", level: "avanzado" })).toBe("Python · Avanzado");
    expect(skillLabel({ name: "Python", level: null })).toBe("Python");
    expect(displayNameOrFallback("  ")).toBe("Persona sin nombre");
  });
});
