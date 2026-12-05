import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createAuthUser, createTestDatabase, errorOf, inRollback, type TestDb } from "./harness";

let db: TestDb;

beforeAll(async () => {
  db = await createTestDatabase();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const FROM = "2030-03-10T03:00:00Z";
const TO = "2030-03-11T03:00:00Z";

async function person(tx: TestDb, name: string): Promise<string> {
  const id = await createAuthUser(tx);
  await tx.query("update public.profiles set display_name = $2 where id = $1", [id, name]);
  return id;
}

async function session(tx: TestDb, teacher: string, learner: string, startsAt: string, status = "accepted"): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `insert into public.sessions (teacher_id, learner_id, skill_id, starts_at, duration_minutes, status, meeting_url)
     select $1, $2, id, $3, 60, $4::public.session_status, 'https://meet.jit.si/campustime-test' from public.skills where slug = 'python'
     returning id`,
    [teacher, learner, startsAt, status],
  );
  return rows[0].id;
}

async function claim(tx: TestDb, from = FROM, to = TO) {
  await tx.exec("set local role service_role");
  const { rows } = await tx.query<{ session_id: string; skill_name: string; teacher_name: string; learner_name: string; meeting_url: string }>(
    "select * from public.claim_session_reminders($1, $2)",
    [from, to],
  );
  await tx.exec("reset role");
  return rows;
}

describe("claim_session_reminders", () => {
  it("devuelve las clases aceptadas del día, una sola vez", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo");
      const lu = await person(tx, "Lu");
      const tomorrow = await session(tx, teo, lu, "2030-03-10T21:00:00Z");
      await session(tx, teo, lu, "2030-03-10T22:00:00Z", "requested");
      await session(tx, teo, lu, "2030-03-10T23:00:00Z", "cancelled");
      await session(tx, teo, lu, "2030-03-11T03:00:00Z"); // el día siguiente (00:00 en Argentina)
      await session(tx, teo, lu, "2030-03-10T02:59:00Z"); // el día anterior

      const first = await claim(tx);
      expect(first).toEqual([
        expect.objectContaining({ session_id: tomorrow, skill_name: "Python", teacher_name: "Teo", learner_name: "Lu", meeting_url: "https://meet.jit.si/campustime-test" }),
      ]);
      expect(await claim(tx)).toEqual([]);
      const marked = await tx.query<{ marked: boolean }>("select reminder_sent_at is not null as marked from public.sessions where id = $1", [tomorrow]);
      expect(marked.rows).toEqual([{ marked: true }]);
    });
  });

  it("saltea a las personas suspendidas y valida el rango", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo");
      const lu = await person(tx, "Lu");
      await session(tx, teo, lu, "2030-03-10T21:00:00Z");
      await tx.query("update public.profiles set suspended_at = now() where id = $1", [lu]);
      expect(await claim(tx)).toEqual([]);

      await tx.exec("savepoint s");
      expect(await errorOf(claim(tx, TO, FROM))).toMatch(/invalid_window/);
      await tx.exec("rollback to savepoint s");
      expect(await errorOf(claim(tx, "2030-03-01T00:00:00Z", "2030-03-11T00:00:00Z"))).toMatch(/invalid_window/);
    });
  });

  it("solo la puede usar el servidor", async () => {
    const message = await inRollback(db, async (tx) => {
      await tx.exec("set local role authenticated");
      return errorOf(tx.query("select * from public.claim_session_reminders($1, $2)", [FROM, TO]));
    });
    expect(message).toMatch(/permission denied/i);
  });
});
