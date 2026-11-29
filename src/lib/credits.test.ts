import { describe, expect, it } from "vitest";

import { formatCredits, movementLabel } from "./credits";

describe("formatCredits", () => {
  it("muestra horas como créditos, con coma decimal y singular", () => {
    expect(formatCredits(120)).toBe("2 créditos");
    expect(formatCredits(60)).toBe("1 crédito");
    expect(formatCredits(90)).toBe("1,5 créditos");
    expect(formatCredits(30)).toBe("0,5 créditos");
    expect(formatCredits(0)).toBe("0 créditos");
    expect(formatCredits(-60)).toBe("1 crédito");
  });
});

describe("movementLabel", () => {
  it("depende del sentido del movimiento", () => {
    expect(movementLabel("session_payment", true)).toBe("Sesión que diste");
    expect(movementLabel("session_payment", false)).toBe("Sesión que recibiste");
    expect(movementLabel("desconocido", true)).toBe("Movimiento");
  });
});
