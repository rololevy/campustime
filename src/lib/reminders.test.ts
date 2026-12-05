import { describe, expect, it } from "vitest";

import { groupReminders, tomorrowWindow, type ClaimedSession } from "./reminders";

describe("tomorrowWindow", () => {
  it("es el día siguiente de Argentina, de 00:00 a 00:00 (UTC-3)", () => {
    // 9 de la mañana en Argentina (12 UTC), cuando corre el cron.
    expect(tomorrowWindow(new Date("2026-12-05T12:00:00Z"))).toEqual({
      date: "2026-12-06",
      from: new Date("2026-12-06T03:00:00Z"),
      to: new Date("2026-12-07T03:00:00Z"),
    });
  });

  it("usa la fecha de Argentina aunque en UTC ya sea otro día", () => {
    // 23:30 del 5 en Argentina = 02:30 del 6 en UTC: mañana sigue siendo el 6.
    expect(tomorrowWindow(new Date("2026-12-06T02:30:00Z")).date).toBe("2026-12-06");
  });

  it("cruza meses y años", () => {
    expect(tomorrowWindow(new Date("2026-12-31T15:00:00Z")).date).toBe("2027-01-01");
  });
});

describe("groupReminders", () => {
  const row = (overrides: Partial<ClaimedSession>): ClaimedSession => ({
    session_id: "s",
    starts_at: "2026-12-06T21:00:00Z",
    duration_minutes: 60,
    meeting_url: "https://meet.jit.si/campustime-x",
    skill_name: "Python",
    teacher_id: "teo",
    teacher_name: "Teo",
    learner_id: "lu",
    learner_name: "Lu",
    ...overrides,
  });

  it("cada persona recibe sus clases, con su rol y la otra persona, en orden", () => {
    const grouped = groupReminders([
      row({ session_id: "b", starts_at: "2026-12-06T22:00:00Z", skill_name: "SQL", teacher_id: "lu", teacher_name: "Lu", learner_id: "ana", learner_name: "Ana" }),
      row({ session_id: "a" }),
    ]);
    expect([...grouped.keys()].sort()).toEqual(["ana", "lu", "teo"]);
    expect(grouped.get("lu")?.map((i) => [i.role, i.skillName, i.otherName])).toEqual([
      ["learn", "Python", "Teo"],
      ["teach", "SQL", "Ana"],
    ]);
    expect(grouped.get("teo")).toEqual([
      { role: "teach", skillName: "Python", otherName: "Lu", startsAt: "2026-12-06T21:00:00Z", durationMinutes: 60, meetingUrl: "https://meet.jit.si/campustime-x" },
    ]);
  });

  it("sin clases, nadie", () => {
    expect(groupReminders([]).size).toBe(0);
  });
});
