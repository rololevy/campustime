import { describe, expect, it } from "vitest";

import { chatErrorMessage, dayLabel, formatClock, formatInboxTime, linkify } from "./chat";

describe("linkify", () => {
  it("separa links de texto y deja afuera la puntuación final", () => {
    expect(linkify("Entrá a https://meet.jit.si/abc. ¡Nos vemos!")).toEqual([
      { type: "text", value: "Entrá a " },
      { type: "link", value: "https://meet.jit.si/abc" },
      { type: "text", value: ". ¡Nos vemos!" },
    ]);
    expect(linkify("(ver http://example.com/a?b=1)")).toEqual([
      { type: "text", value: "(ver " },
      { type: "link", value: "http://example.com/a?b=1" },
      { type: "text", value: ")" },
    ]);
  });

  it("no inventa links", () => {
    expect(linkify("javascript:alert(1) y www.algo.com")).toEqual([{ type: "text", value: "javascript:alert(1) y www.algo.com" }]);
    expect(linkify("")).toEqual([]);
  });
});

describe("fechas del chat (hora de Argentina)", () => {
  const now = new Date("2026-12-01T15:00:00Z"); // martes 1/12, 12:00

  it("muestra hora, 'ayer' o la fecha corta en la bandeja", () => {
    expect(formatClock("2026-12-01T14:05:00Z")).toBe("11:05");
    expect(formatInboxTime("2026-12-01T14:05:00Z", now)).toBe("11:05");
    expect(formatInboxTime("2026-11-30T20:00:00Z", now)).toBe("ayer");
    expect(formatInboxTime("2026-11-20T20:00:00Z", now)).toBe("20 nov");
  });

  it("arma separadores de día", () => {
    expect(dayLabel("2026-12-01T03:30:00Z", now)).toBe("Hoy"); // 00:30 del 1/12
    expect(dayLabel("2026-12-01T02:30:00Z", now)).toBe("Ayer"); // 23:30 del 30/11
    expect(dayLabel("2026-11-27T15:00:00Z", now)).toBe("Viernes, 27 de noviembre");
  });
});

describe("chatErrorMessage", () => {
  it("traduce los errores de la base", () => {
    expect(chatErrorMessage("rate_limited")).toContain("muchos mensajes");
    expect(chatErrorMessage("x")).toBe("No pudimos mandar el mensaje. Probá de nuevo.");
  });
});
