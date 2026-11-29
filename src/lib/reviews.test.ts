import { describe, expect, it } from "vitest";

import { donationErrorMessage, donationSchema } from "./donations";
import { canStillReview, formatRating, ratingSummary, reviewErrorMessage, reviewSchema } from "./reviews";

const id = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("reseñas", () => {
  it("valida estrellas y comentario", () => {
    expect(reviewSchema.parse({ sessionId: id, rating: "4", comment: "  Muy bien  " })).toEqual({ sessionId: id, rating: 4, comment: "Muy bien" });
    expect(reviewSchema.parse({ sessionId: id, rating: "5" }).comment).toBe("");
    expect(reviewSchema.safeParse({ sessionId: id, rating: "0" }).success).toBe(false);
    expect(reviewSchema.safeParse({ sessionId: id, rating: "" }).success).toBe(false);
    expect(reviewSchema.safeParse({ sessionId: id, rating: "3", comment: "x".repeat(501) }).success).toBe(false);
  });

  it("formatea la calificación", () => {
    expect(formatRating(4.5)).toBe("4,5");
    expect(formatRating(5)).toBe("5,0");
    expect(ratingSummary(4.5, 2)).toBe("★ 4,5 · 2 reseñas");
    expect(ratingSummary(5, 1)).toBe("★ 5,0 · 1 reseña");
    expect(ratingSummary(null, 0)).toBeNull();
  });

  it("calcula el plazo para calificar", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(canStillReview("2026-12-04T12:00:01Z", now)).toBe(true);
    expect(canStillReview("2026-12-03T12:00:00Z", now)).toBe(false);
    expect(canStillReview(null, now)).toBe(false);
  });

  it("traduce errores", () => {
    expect(reviewErrorMessage("already_reviewed")).toBe("Ya calificaste esta clase.");
    expect(donationErrorMessage("donation_limit_reached")).toContain("tope");
  });
});

describe("donaciones", () => {
  it("acepta solo montos ofrecidos y notas cortas", () => {
    expect(donationSchema.parse({ toUserId: id, minutes: "60", memo: " ¡Gracias! " })).toEqual({ toUserId: id, minutes: 60, memo: "¡Gracias!" });
    expect(donationSchema.safeParse({ toUserId: id, minutes: "45" }).success).toBe(false);
    expect(donationSchema.safeParse({ toUserId: id, minutes: "60", memo: "x".repeat(201) }).success).toBe(false);
  });
});
