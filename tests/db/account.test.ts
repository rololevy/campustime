import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDatabase, inRollback, type TestDb } from "./harness";

let db: TestDb;

beforeAll(async () => {
  db = await createTestDatabase();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const unique = () => crypto.randomUUID().slice(0, 8);

async function as(tx: TestDb, userId: string | null) {
  await tx.exec("reset role");
  if (!userId) return;
  await tx.exec("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
}

async function failure(tx: TestDb, run: () => Promise<unknown>): Promise<string> {
  await tx.exec("savepoint intento");
  try {
    await run();
  } catch (error) {
    await tx.exec("rollback to savepoint intento");
    return (error as Error).message;
  }
  await tx.exec("release savepoint intento");
  throw new Error("Se esperaba un error y la operación terminó bien.");
}

/** Persona acreditada que enseña Python los miércoles de 14 a 18. */
async function person(tx: TestDb, name: string): Promise<{ id: string; email: string }> {
  await as(tx, null);
  const email = `${unique()}@frba.utn.edu.ar`;
  const { rows } = await tx.query<{ id: string }>(
    "insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), $1, now()) returning id",
    [email],
  );
  const id = rows[0].id;
  await tx.query("update public.profiles set display_name = $2 where id = $1", [id, name]);
  await tx.query(
    `insert into public.affiliations (user_id, email, email_domain, institution_id, status)
     select $1, $2, 'frba.utn.edu.ar', id, 'active' from public.institutions where slug = 'utn'`,
    [id, email],
  );
  await tx.query("insert into public.user_skills (user_id, skill_id, direction) select $1, id, 'teach' from public.skills where slug = 'python'", [id]);
  await tx.query("insert into public.availability_slots (user_id, weekday, start_time, end_time) values ($1, 3, '14:00', '18:00')", [id]);
  return { id, email };
}

const NEXT_WEDNESDAY_15 = `(date_trunc('week', now() at time zone 'America/Argentina/Buenos_Aires') + interval '9 days 15 hours') at time zone 'America/Argentina/Buenos_Aires'`;

async function call<T = Record<string, unknown>>(tx: TestDb, who: string, sql: string, params: unknown[] = []) {
  await as(tx, who);
  return (await tx.query<T>(sql, params)).rows;
}

async function checkLedger(tx: TestDb) {
  await as(tx, null);
  const total = await tx.query<{ sum: number }>("select coalesce(sum(balance_minutes), 0)::int as sum from public.credit_accounts");
  expect(total.rows[0].sum).toBe(0);
  const mismatched = await tx.query(
    `select a.owner_id from public.credit_accounts a
      where a.kind = 'user'
        and a.held_minutes <> coalesce((select sum(s.duration_minutes) from public.sessions s
                                         where s.learner_id = a.owner_id and s.status in ('requested', 'accepted', 'disputed')), 0)`,
  );
  expect(mismatched.rows).toEqual([]);
}

describe("términos", () => {
  it("se guarda la versión aceptada y solo con la función", async () => {
    await inRollback(db, async (tx) => {
      const { id } = await person(tx, "Ana");
      await call(tx, id, "select public.accept_terms('2026-12-06')");
      expect(await call(tx, id, "select terms_version from public.profiles where id = $1", [id])).toEqual([{ terms_version: "2026-12-06" }]);
      expect(await failure(tx, () => call(tx, id, "select public.accept_terms('cualquiera')"))).toContain("invalid_version");
      expect(await failure(tx, () => call(tx, id, "update public.profiles set terms_version = '2099-01-01' where id = $1", [id]))).toContain(
        "permission denied",
      );
    });
  });
});

describe("exportar mis datos", () => {
  it("incluye todo lo propio y no los reportes sobre la persona", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      await call(tx, ana.id, `select public.request_session($1, (select id from public.skills where slug = 'python'), ${NEXT_WEDNESDAY_15}, 60, 'Listas')`, [beto.id]);
      await as(tx, null);
      const { rows: conv } = await tx.query<{ id: string }>("select id from public.conversations where $1 in (user_a, user_b)", [ana.id]);
      await call(tx, ana.id, "select public.send_message($1, 'Hola Beto')", [conv[0].id]);
      await call(tx, beto.id, "select public.send_message($1, 'Hola Ana')", [conv[0].id]);
      await call(tx, beto.id, "select public.report_user($1, 'profile', null, 'spam')", [ana.id]);
      await call(tx, ana.id, "select public.report_user($1, 'profile', null, 'harassment', 'Me insulta')", [beto.id]);
      await as(tx, null);
      await tx.query(
        "insert into public.waitlist_entries (email, university_name, consent_version) values ($1, 'UTN', '2026-11-24')",
        [ana.email],
      );

      const [{ data }] = await call<{ data: Record<string, unknown> }>(tx, ana.id, "select public.export_my_data() as data");
      expect(data).toMatchObject({
        login: { email: ana.email },
        profile: { display_name: "Ana" },
        affiliations: [{ email: ana.email, status: "active", institution: "Universidad Tecnológica Nacional" }],
        skills: [{ skill: "Python", direction: "teach" }],
        availability: [{ weekday: 3 }],
        sessions: [{ role: "learner", with: "Beto", skill: "Python", status: "requested", note: "Listas" }],
        conversations: [
          {
            with: "Beto",
            messages: [
              { from: "me", body: "Hola Beto" },
              { from: "other", body: "Hola Ana" },
            ],
          },
        ],
        credits: { balance_minutes: 120, held_minutes: 60 },
        reports_made: [{ reason: "harassment", details: "Me insulta" }],
        waitlist: [{ university_name: "UTN" }],
        staff_role: null,
      });
      // El reporte de Beto sobre Ana no se exporta (protege a quien reporta).
      expect(JSON.stringify(data)).not.toContain("spam");
      expect((data.credits as { movements: unknown[] }).movements).toHaveLength(1);

      await as(tx, null);
      await tx.exec("set local role anon");
      expect(await failure(tx, () => tx.query("select public.export_my_data()"))).toContain("permission denied");
    });
  });
});

describe("borrar la cuenta", () => {
  it("devuelve las reservas de las clases abiertas y deja el libro mayor en orden", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      // Ana le pidió una clase a Beto, y Beto le pidió una a Ana (otro horario).
      await call(tx, ana.id, `select public.request_session($1, (select id from public.skills where slug = 'python'), ${NEXT_WEDNESDAY_15}, 60)`, [beto.id]);
      await call(tx, beto.id, `select public.request_session($1, (select id from public.skills where slug = 'python'), ${NEXT_WEDNESDAY_15} + interval '1 hour', 60)`, [ana.id]);
      await as(tx, null);
      await tx.query("insert into public.waitlist_entries (email, university_name, consent_version) values ($1, 'UTN', '2026-11-24')", [ana.email]);

      const [{ n }] = await call<{ n: number }>(tx, ana.id, "select public.prepare_account_deletion() as n");
      expect(n).toBe(2);
      await checkLedger(tx);

      // El servidor borra el usuario de Auth: todo lo demás cae en cascada.
      await as(tx, null);
      await tx.query("delete from auth.users where id = $1", [ana.id]);
      await checkLedger(tx);
      const { rows } = await tx.query<{ profile: number; sessions: number; waitlist: number; fund: number; beto_held: number }>(
        `select (select count(*)::int from public.profiles where id = $1) as profile,
                (select count(*)::int from public.sessions where $1 in (teacher_id, learner_id)) as sessions,
                (select count(*)::int from public.waitlist_entries where email = $2) as waitlist,
                (select balance_minutes from public.credit_accounts where kind = 'community_fund') as fund,
                (select held_minutes from public.credit_accounts where owner_id = $3) as beto_held`,
        [ana.id, ana.email, beto.id],
      );
      expect(rows[0]).toMatchObject({ profile: 0, sessions: 0, waitlist: 0, beto_held: 0 });
      expect(rows[0].fund).toBeGreaterThanOrEqual(120);
    });
  });
});
