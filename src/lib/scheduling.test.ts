import { describe, expect, it } from "vitest";

import { addDays, bookableDays, formatDay, formatDuration, formatSessionWhen, isoWeekday, localDate, toInstant } from "./scheduling";

describe("fechas en Argentina", () => {
  it("calcula la fecha local, el día de la semana y suma días", () => {
    // 01:00 UTC del 2 de diciembre = 22:00 del 1 de diciembre en Argentina.
    expect(localDate(new Date("2026-12-02T01:00:00Z"))).toBe("2026-12-01");
    expect(isoWeekday("2026-11-30")).toBe(1); // lunes
    expect(isoWeekday("2026-12-06")).toBe(7); // domingo
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(toInstant("2026-12-01", "18:00").toISOString()).toBe("2026-12-01T21:00:00.000Z");
  });

  it("arma textos legibles", () => {
    expect(formatDay("2026-12-01")).toBe("martes 1 de diciembre");
    expect(formatSessionWhen("2026-12-01T21:00:00Z", 90)).toBe("martes 1 de diciembre, 18:00 a 19:30");
    expect(formatDuration(30)).toBe("30 minutos");
    expect(formatDuration(60)).toBe("1 hora");
    expect(formatDuration(120)).toBe("2 horas");
    expect(formatDuration(90)).toBe("1 h 30 min");
  });
});

describe("bookableDays", () => {
  // Lunes 30/11/2026 a las 17:00 de Argentina.
  const now = new Date("2026-11-30T20:00:00Z");
  const slots = [
    { weekday: 1, start: "18:00", end: "20:00" }, // lunes
    { weekday: 3, start: "09:00", end: "10:00" }, // miércoles
  ];

  it("ofrece inicios cada 30 minutos que entran enteros en la franja", () => {
    const days = bookableDays(slots, now, 60, 8);
    expect(days.map((d) => d.date)).toEqual(["2026-11-30", "2026-12-02", "2026-12-07"]);
    // Hoy: 18:00 queda a menos de 70 minutos, así que arranca 18:30.
    expect(days[0].times).toEqual(["18:30", "19:00"]);
    expect(days[1].times).toEqual(["09:00"]);
    expect(days[2].times).toEqual(["18:00", "18:30", "19:00"]);
  });

  it("omite los días donde no entra la duración", () => {
    expect(bookableDays(slots, now, 120, 8).map((d) => d.date)).toEqual(["2026-12-07"]);
  });

  it("no repite horarios si hay franjas superpuestas", () => {
    const overlapping = [...slots, { weekday: 3, start: "09:00", end: "09:30" }];
    expect(bookableDays(overlapping, now, 30, 3)[1].times).toEqual(["09:00", "09:30"]);
  });
});
