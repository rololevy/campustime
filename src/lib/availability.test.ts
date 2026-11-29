import { describe, expect, it } from "vitest";

import { formatTime, mergeSlot, parseTime, slotSchema, type Slot } from "./availability";

describe("horarios", () => {
  it("convierte entre texto y minutos", () => {
    expect(parseTime("14:30")).toBe(870);
    expect(parseTime("09:00:00")).toBe(540);
    expect(formatTime(870)).toBe("14:30");
    expect(formatTime(0)).toBe("00:00");
  });
});

describe("slotSchema", () => {
  it("acepta franjas válidas y las pasa a minutos", () => {
    expect(slotSchema.parse({ weekday: "3", start: "14:00", end: "18:30" })).toEqual({ weekday: 3, start: 840, end: 1110 });
  });

  it("rechaza días, horarios u órdenes inválidos", () => {
    expect(slotSchema.safeParse({ weekday: "8", start: "10:00", end: "11:00" }).success).toBe(false);
    expect(slotSchema.safeParse({ weekday: "", start: "10:00", end: "11:00" }).success).toBe(false);
    expect(slotSchema.safeParse({ weekday: "1", start: "10:15", end: "11:00" }).success).toBe(false);
    expect(slotSchema.safeParse({ weekday: "1", start: "24:00", end: "23:30" }).success).toBe(false);
    expect(slotSchema.safeParse({ weekday: "1", start: "11:00", end: "11:00" }).success).toBe(false);
    expect(slotSchema.safeParse({ weekday: "1", start: "12:00", end: "11:00" }).success).toBe(false);
  });
});

describe("mergeSlot", () => {
  const existing: Slot[] = [
    { id: "a", weekday: 1, start: 540, end: 660 }, // lunes 9–11
    { id: "b", weekday: 1, start: 840, end: 960 }, // lunes 14–16
    { id: "c", weekday: 2, start: 600, end: 720 }, // martes 10–12
  ];

  it("agrega una franja que no toca ninguna", () => {
    expect(mergeSlot(existing, { weekday: 1, start: 1080, end: 1200 })).toEqual({
      range: { weekday: 1, start: 1080, end: 1200 },
      absorbed: [],
    });
  });

  it("fusiona las que se superponen o se tocan el mismo día", () => {
    expect(mergeSlot(existing, { weekday: 1, start: 660, end: 870 })).toEqual({
      range: { weekday: 1, start: 540, end: 960 },
      absorbed: ["a", "b"],
    });
  });

  it("no mezcla días distintos", () => {
    expect(mergeSlot(existing, { weekday: 3, start: 600, end: 720 })?.absorbed).toEqual([]);
  });

  it("no hace nada si la franja ya está cubierta", () => {
    expect(mergeSlot(existing, { weekday: 1, start: 570, end: 630 })).toBeNull();
  });
});
