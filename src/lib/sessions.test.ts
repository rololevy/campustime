import { describe, expect, it } from "vitest";

import {
  disputeReasonSchema,
  jitsiUrl,
  meetingUrlSchema,
  outcomeLabel,
  requestSessionSchema,
  sessionErrorMessage,
  sessionStage,
} from "./sessions";

const start = "2026-12-01T21:00:00Z"; // 18:00 en Argentina
const at = (iso: string) => new Date(iso);
const base = { startsAt: start, durationMinutes: 60, teacherConfirmedAt: null };

describe("sessionStage", () => {
  it("un pedido es para responder (quien enseña) o para esperar (quien aprende)", () => {
    expect(sessionStage({ ...base, status: "requested", role: "teacher" }, at("2026-11-30T12:00:00Z"))).toBe("respond");
    expect(sessionStage({ ...base, status: "requested", role: "learner" }, at("2026-11-30T12:00:00Z"))).toBe("waiting_response");
  });

  it("una sesión aceptada pasa por próxima, en curso y para confirmar", () => {
    const accepted = { ...base, status: "accepted" as const, role: "learner" as const };
    expect(sessionStage(accepted, at("2026-12-01T20:59:00Z"))).toBe("upcoming");
    expect(sessionStage(accepted, at("2026-12-01T21:30:00Z"))).toBe("in_progress");
    expect(sessionStage(accepted, at("2026-12-01T22:00:00Z"))).toBe("confirm");
  });

  it("si quien enseña ya confirmó, espera a quien aprende", () => {
    const teacher = { ...base, status: "accepted" as const, role: "teacher" as const };
    const later = at("2026-12-02T00:00:00Z");
    expect(sessionStage(teacher, later)).toBe("confirm");
    expect(sessionStage({ ...teacher, teacherConfirmedAt: "2026-12-01T23:00:00Z" }, later)).toBe("waiting_learner");
    expect(sessionStage({ ...teacher, role: "learner", teacherConfirmedAt: "2026-12-01T23:00:00Z" }, later)).toBe("confirm");
  });

  it("las demás quedan en revisión o en el historial", () => {
    expect(sessionStage({ ...base, status: "disputed", role: "teacher" }, at(start))).toBe("disputed");
    for (const status of ["completed", "rejected", "cancelled", "expired", "refunded"] as const) {
      expect(sessionStage({ ...base, status, role: "teacher" }, at(start))).toBe("past");
    }
  });
});

describe("outcomeLabel", () => {
  const done = { status: "completed" as const, paid: true, durationMinutes: 90, cancelledByMe: false };
  it("explica qué pasó con los créditos", () => {
    expect(outcomeLabel({ ...done, role: "teacher" })).toBe("Completada · ganaste 1,5 créditos");
    expect(outcomeLabel({ ...done, role: "learner" })).toBe("Completada · usaste 1,5 créditos");
    expect(outcomeLabel({ ...done, role: "learner", paid: false })).toContain("sin pago");
    expect(outcomeLabel({ ...done, status: "cancelled", role: "learner", cancelledByMe: true })).toBe("La cancelaste");
    expect(outcomeLabel({ ...done, status: "rejected", role: "learner" })).toContain("Se devolvieron los créditos");
    expect(outcomeLabel({ ...done, status: "expired", role: "teacher" })).toBe("No respondiste a tiempo");
  });
});

describe("validación", () => {
  const ids = { teacherId: "0f8fad5b-d9cb-469f-a165-70867728950e", skillId: "7c9e6679-7425-40de-944b-e07fc1f90ae7" };

  it("arma el instante en hora de Argentina", () => {
    expect(requestSessionSchema.parse({ ...ids, date: "2026-12-01", time: "18:30", duration: "60", note: "  Parcial  " })).toEqual({
      ...ids,
      startsAt: "2026-12-01T21:30:00.000Z",
      duration: 60,
      note: "Parcial",
    });
  });

  it("rechaza duraciones, horarios o notas inválidas", () => {
    const ok = { ...ids, date: "2026-12-01", time: "18:30", duration: "60" };
    expect(requestSessionSchema.safeParse({ ...ok, duration: "45" }).success).toBe(false);
    expect(requestSessionSchema.safeParse({ ...ok, time: "18:15" }).success).toBe(false);
    expect(requestSessionSchema.safeParse({ ...ok, skillId: "" }).success).toBe(false);
    expect(requestSessionSchema.safeParse({ ...ok, note: "x".repeat(501) }).success).toBe(false);
  });

  it("valida el link y el motivo de una disputa", () => {
    expect(meetingUrlSchema.safeParse(" https://meet.google.com/abc-defg-hij ").success).toBe(true);
    expect(meetingUrlSchema.safeParse("http://zoom.us/j/1").success).toBe(false);
    expect(meetingUrlSchema.safeParse("https://zoom.us/j/1 extra").success).toBe(false);
    expect(disputeReasonSchema.safeParse("No vino").success).toBe(false);
    expect(disputeReasonSchema.safeParse("No se conectó nunca").success).toBe(true);
  });

  it("genera links de Jitsi y traduce errores de la base", () => {
    expect(jitsiUrl("0f8fad5b-d9cb-469f-a165-70867728950e")).toBe("https://meet.jit.si/CampusTime-0f8fad5bd9cb469fa165");
    expect(meetingUrlSchema.safeParse(jitsiUrl()).success).toBe(true);
    expect(sessionErrorMessage('new row violates... time_conflict')).toContain("se superpone");
    expect(sessionErrorMessage("otra cosa")).toBe("Algo salió mal. Probá de nuevo en un rato.");
  });
});
