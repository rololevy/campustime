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

async function as(tx: TestDb, userId: string | null, aal: "aal1" | "aal2" = "aal2") {
  await tx.exec("reset role");
  if (!userId) return;
  await tx.exec("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated", aal })]);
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

/** Persona acreditada en la UTN que enseña Python; `role` la suma al equipo. */
async function person(tx: TestDb, name: string, role?: "admin" | "moderator", email = `${unique()}@frba.utn.edu.ar`): Promise<string> {
  await as(tx, null);
  const { rows } = await tx.query<{ id: string }>(
    "insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), $1, now()) returning id",
    [email],
  );
  const id = rows[0].id;
  await tx.query("update public.profiles set display_name = $2 where id = $1", [id, name]);
  await tx.query(
    `insert into public.affiliations (user_id, email, email_domain, institution_id, status)
     select $1, $2, 'frba.utn.edu.ar', id, 'active' from public.institutions where slug = 'utn'`,
    [id, `${unique()}@frba.utn.edu.ar`],
  );
  await tx.query("insert into public.user_skills (user_id, skill_id, direction) select $1, id, 'teach' from public.skills where slug = 'python'", [id]);
  if (role) await tx.query("select public.grant_staff_role($1, $2)", [id, role]);
  return id;
}

async function call<T = Record<string, unknown>>(tx: TestDb, who: string, sql: string, params: unknown[] = []) {
  await as(tx, who);
  return (await tx.query<T>(sql, params)).rows;
}

async function waitlist(tx: TestDb, email: string, daysAgo: number, institutionSlug: string | null = "utn") {
  await as(tx, null);
  await tx.query(
    `insert into public.waitlist_entries (email, university_name, consent_version, created_at, institution_id, wants_to_learn)
     values ($1, 'Universidad', '2026-12-02', now() - make_interval(days => $2),
             (select id from public.institutions where slug = $3), 'Álgebra')`,
    [email, daysAgo, institutionSlug],
  );
}

type Summary = { total: number; invited: number; members: number; pending: number; daily_limit: number; remaining_today: number };

describe("invitaciones desde la lista de espera", () => {
  it("solo admin, con el segundo paso verificado", async () => {
    await inRollback(db, async (tx) => {
      const mod = await person(tx, "Mode", "moderator");
      const adm = await person(tx, "Admi", "admin");
      for (const sql of [
        "select public.admin_waitlist_summary()",
        "select * from public.admin_claim_waitlist_invites(5)",
        "select public.admin_release_waitlist_invites(array[]::uuid[])",
      ]) {
        expect(await failure(tx, () => call(tx, mod, sql))).toContain("forbidden");
        await as(tx, adm, "aal1");
        expect(await failure(tx, () => tx.query(sql))).toContain("mfa_required");
      }
    });
  });

  it("invita por orden de inscripción, saltea a quien ya tiene cuenta y respeta el tope diario", async () => {
    await inRollback(db, async (tx) => {
      const adm = await person(tx, "Admi", "admin");
      await person(tx, "Ya Tiene", undefined, "ya-tiene@gmail.com");
      await as(tx, null);
      await tx.query("update private.settings set value = 2 where key = 'waitlist_invites_per_day'");

      await waitlist(tx, "primera@frba.utn.edu.ar", 5);
      await waitlist(tx, "ya-tiene@gmail.com", 4);
      await waitlist(tx, "segunda@gmail.com", 3, null);
      await waitlist(tx, "tercera@gmail.com", 2);

      const before = (await call<{ s: Summary }>(tx, adm, "select public.admin_waitlist_summary() as s"))[0].s;
      expect(before).toMatchObject({ total: 4, invited: 0, members: 1, pending: 3, daily_limit: 2, remaining_today: 2 });

      const first = await call<{ id: string; email: string; wants_to_learn: string }>(tx, adm, "select * from public.admin_claim_waitlist_invites(10)");
      expect(first.map((r) => r.email)).toEqual(["primera@frba.utn.edu.ar", "segunda@gmail.com"]);
      expect(first[0].wants_to_learn).toBe("Álgebra");

      expect(await failure(tx, () => call(tx, adm, "select * from public.admin_claim_waitlist_invites(10)"))).toContain("daily_limit");

      // Si un email no salió, vuelve a quedar pendiente y libera cupo.
      const released = await call<{ n: number }>(tx, adm, "select public.admin_release_waitlist_invites($1) as n", [[first[1].id]]);
      expect(released[0].n).toBe(1);
      const again = await call<{ email: string }>(tx, adm, "select * from public.admin_claim_waitlist_invites(10)");
      expect(again.map((r) => r.email)).toEqual(["segunda@gmail.com"]);

      const after = (await call<{ s: Summary }>(tx, adm, "select public.admin_waitlist_summary() as s"))[0].s;
      expect(after).toMatchObject({ invited: 2, members: 1, pending: 1, remaining_today: 0 });

      const audit = await call<{ action: string }>(tx, adm, "select action from public.admin_list_audit() order by id");
      expect(audit.map((a) => a.action).filter((a) => a.startsWith("waitlist"))).toEqual([
        "waitlist_invited",
        "waitlist_invites_failed",
        "waitlist_invited",
      ]);
    });
  });

  it("filtra por universidad", async () => {
    await inRollback(db, async (tx) => {
      const adm = await person(tx, "Admi", "admin");
      await waitlist(tx, "sin-universidad@gmail.com", 3, null);
      await waitlist(tx, "utn@frba.utn.edu.ar", 2);
      await as(tx, null);
      const { rows } = await tx.query<{ id: string }>("select id from public.institutions where slug = 'utn'");
      const invited = await call<{ email: string }>(tx, adm, "select * from public.admin_claim_waitlist_invites(10, $1)", [rows[0].id]);
      expect(invited.map((r) => r.email)).toEqual(["utn@frba.utn.edu.ar"]);
    });
  });
});

type Metrics = {
  accredited: number;
  activated: number;
  cohort_30d: number;
  cohort_30d_with_class: number;
  requests_closed: number;
  requests_completed: number;
  requests_answerable: number;
  requests_answered_24h: number;
  median_response_hours: number | null;
  weekly: { week_start: string; accredited: number; completed: number; minutes_taught: number }[];
  by_institution: { name: string; accredited: number; activated: number; teachers: number; completed: number }[];
};

describe("métricas de la beta", () => {
  it("calcula los cuatro objetivos, semana a semana y por universidad", async () => {
    await inRollback(db, async (tx) => {
      const mod = await person(tx, "Mode", "moderator");
      const metrics = async () => (await call<{ m: Metrics }>(tx, mod, "select public.admin_beta_metrics() as m"))[0].m;
      const base = await metrics();

      const a = await person(tx, "Ana");
      const b = await person(tx, "Beto");
      const c = await person(tx, "Ceci");
      await as(tx, null);
      // Ana y Beto se acreditaron hace 40 días; Ceci recién y sin habilidades.
      await tx.query(
        `update public.credit_movements m set created_at = now() - interval '40 days'
           from public.credit_accounts ac
          where ac.id = m.to_account and ac.owner_id = any ($1) and m.kind = 'welcome_bonus'`,
        [[a, b]],
      );
      await tx.query("delete from public.user_skills where user_id = $1", [c]);

      const session = (teacher: string, learner: string, status: string, createdDaysAgo: number, respondedAfterHours: number | null, completedDaysAgo: number | null) =>
        tx.query(
          `insert into public.sessions (teacher_id, learner_id, skill_id, starts_at, duration_minutes, status, created_at, responded_at, completed_at, paid)
           select $1, $2, id, now() - make_interval(days => $4) + interval '1 day', 60, $3::text::public.session_status,
                  now() - make_interval(days => $4),
                  now() - make_interval(days => $4) + make_interval(hours => $5),
                  now() - make_interval(days => $6), $3::text = 'completed'
           from public.skills where slug = 'python'`,
          [teacher, learner, status, createdDaysAgo, respondedAfterHours, completedDaysAgo],
        );
      await session(a, c, "completed", 36, 2, 35); // Ana enseña dentro de sus primeros 30 días.
      await session(b, a, "completed", 6, 30, 5); // Beto, recién a los 35 días.
      await session(a, b, "rejected", 3, 1, null);
      await session(a, b, "expired", 4, null, null);
      await session(a, b, "cancelled", 1, null, null);
      await tx.query(
        `insert into public.sessions (teacher_id, learner_id, skill_id, starts_at, duration_minutes, created_at)
         select $1, $2, id, now() + interval '2 days', 60, now() - interval '2 hours' from public.skills where slug = 'python'`,
        [a, b],
      );

      const m = await metrics();
      expect(m.accredited - base.accredited).toBe(3);
      expect(m.activated - base.activated).toBe(2);
      expect(m.cohort_30d - base.cohort_30d).toBe(2);
      expect(m.cohort_30d_with_class - base.cohort_30d_with_class).toBe(1);
      expect(m.requests_closed - base.requests_closed).toBe(5);
      expect(m.requests_completed - base.requests_completed).toBe(2);
      // Respondidos (2 h, 30 h, 1 h) más el vencido; el pedido de hace 2 horas y el cancelado no cuentan.
      expect(m.requests_answerable - base.requests_answerable).toBe(4);
      expect(m.requests_answered_24h - base.requests_answered_24h).toBe(2);
      expect(Number(m.median_response_hours)).toBe(2);

      expect(m.weekly).toHaveLength(8);
      const sum = (rows: Metrics["weekly"], key: "accredited" | "completed" | "minutes_taught") => rows.reduce((total, row) => total + row[key], 0);
      expect(sum(m.weekly, "accredited") - sum(base.weekly, "accredited")).toBe(3);
      expect(sum(m.weekly, "completed") - sum(base.weekly, "completed")).toBe(2);
      expect(sum(m.weekly, "minutes_taught") - sum(base.weekly, "minutes_taught")).toBe(120);

      const utn = (rows: Metrics["by_institution"]) => rows.find((row) => row.name.includes("Tecnológica")) ?? { accredited: 0, activated: 0, teachers: 0, completed: 0 };
      expect(utn(m.by_institution)).toMatchObject({
        accredited: utn(base.by_institution).accredited + 3,
        activated: utn(base.by_institution).activated + 2,
        teachers: utn(base.by_institution).teachers + 2,
        completed: utn(base.by_institution).completed + 2,
      });
    });
  });

  it("las ve todo el equipo, nadie más", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      expect(await failure(tx, () => call(tx, ana, "select public.admin_beta_metrics()"))).toContain("forbidden");
    });
  });
});
