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

/** Sesión de la persona. Por defecto con el segundo paso verificado (aal2), como el equipo en el panel. */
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

/** Persona acreditada que enseña Python los miércoles de 14 a 18; `role` la suma al equipo. */
async function person(tx: TestDb, name: string, role?: "admin" | "moderator"): Promise<string> {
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
  if (role) await tx.query("select public.grant_staff_role($1, $2)", [id, role]);
  return id;
}

const NEXT_WEDNESDAY_15 = `(date_trunc('week', now() at time zone 'America/Argentina/Buenos_Aires') + interval '9 days 15 hours') at time zone 'America/Argentina/Buenos_Aires'`;

async function call<T = Record<string, unknown>>(tx: TestDb, who: string, sql: string, params: unknown[] = []) {
  await as(tx, who);
  return (await tx.query<T>(sql, params)).rows;
}

async function account(tx: TestDb, userId: string) {
  await as(tx, null);
  const { rows } = await tx.query<{ balance: number; held: number }>(
    "select balance_minutes as balance, held_minutes as held from public.credit_accounts where owner_id = $1",
    [userId],
  );
  return rows[0];
}

async function audit(tx: TestDb, who: string) {
  return call<{ actor_name: string; action: string }>(tx, who, "select actor_name, action from public.admin_list_audit() order by id");
}

describe("panel de administración", () => {
  it("solo el equipo entra; los dominios, solo admin", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const mod = await person(tx, "Mode", "moderator");
      const adm = await person(tx, "Admi", "admin");

      expect(await call(tx, ana, "select public.my_staff_role() as r")).toEqual([{ r: null }]);
      expect(await call(tx, mod, "select public.my_staff_role() as r")).toEqual([{ r: "moderator" }]);
      for (const sql of [
        "select public.admin_overview()",
        "select * from public.admin_list_reports()",
        "select * from public.admin_list_disputes()",
        "select * from public.admin_list_audit()",
        "select * from public.admin_list_suspended()",
      ]) {
        expect(await failure(tx, () => call(tx, ana, sql))).toContain("forbidden");
      }
      expect(await failure(tx, () => call(tx, mod, "select * from public.admin_list_domain_requests()"))).toContain("forbidden");
      await call(tx, adm, "select * from public.admin_list_domain_requests()");

      // Nadie del equipo se da roles ni lee las tablas directo.
      expect(await failure(tx, () => call(tx, adm, "select public.grant_staff_role($1, 'admin')", [ana]))).toContain("permission denied");
      expect(await failure(tx, () => call(tx, adm, "select * from public.audit_log"))).toContain("permission denied");

      // Un miembro suspendido pierde el acceso.
      await as(tx, null);
      await tx.query("update public.profiles set suspended_at = now() where id = $1", [mod]);
      expect(await failure(tx, () => call(tx, mod, "select public.admin_overview()"))).toContain("forbidden");
    });
  });

  it("exige la verificación en dos pasos (aal2) para todo el panel", async () => {
    await inRollback(db, async (tx) => {
      const mod = await person(tx, "Mode", "moderator");
      const adm = await person(tx, "Admi", "admin");
      // Sin el segundo paso: el rol se puede consultar (para guiar a configurarlo), pero nada más.
      await as(tx, mod, "aal1");
      expect((await tx.query("select public.my_staff_role() as r")).rows).toEqual([{ r: "moderator" }]);
      for (const [who, sql] of [
        [mod, "select public.admin_overview()"],
        [mod, "select * from public.admin_list_reports()"],
        [mod, "select * from public.admin_list_audit()"],
        [adm, "select * from public.admin_list_domain_requests()"],
      ] as const) {
        expect(
          await failure(tx, async () => {
            await as(tx, who, "aal1");
            await tx.query(sql);
          }),
        ).toContain("mfa_required");
      }
      // Con el segundo paso, funciona.
      await call(tx, mod, "select public.admin_overview()");
    });
  });

  it("muestra métricas", async () => {
    await inRollback(db, async (tx) => {
      const mod = await person(tx, "Mode", "moderator");
      await person(tx, "Ana");
      const [{ m }] = await call<{ m: Record<string, number> }>(tx, mod, "select public.admin_overview() as m");
      expect(m).toMatchObject({ reports_open: 0, disputes_open: 0, domains_pending: 0 });
      expect(Number(m.accredited)).toBeGreaterThanOrEqual(2);
      expect(Number(m.teachers)).toBeGreaterThanOrEqual(2);
    });
  });

  it("resolver un reporte con suspensión cancela las clases futuras y queda registrado", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      const mod = await person(tx, "Mode", "moderator");
      await call(tx, ana, `select public.request_session($1, (select id from public.skills where slug = 'python'), ${NEXT_WEDNESDAY_15}, 60)`, [beto]);
      expect((await account(tx, ana)).held).toBe(60);
      const [{ id: reportId }] = await call<{ id: string }>(tx, ana, "select public.report_user($1, 'profile', null, 'harassment', 'Me insulta') as id", [beto]);

      const open = await call<{ reported_name: string; reports_against: number; details: string }>(
        tx,
        mod,
        "select reported_name, reports_against, details from public.admin_list_reports('open')",
      );
      expect(open).toEqual([{ reported_name: "Beto", reports_against: 1, details: "Me insulta" }]);

      await call(tx, mod, "select public.admin_resolve_report($1, 'resolved', 'Confirmado por capturas', true)", [reportId]);
      await as(tx, null);
      const { rows } = await tx.query<{ suspended: boolean; status: string }>(
        "select (select suspended_at is not null from public.profiles where id = $1) as suspended, (select status from public.sessions where teacher_id = $1) as status",
        [beto],
      );
      expect(rows[0]).toEqual({ suspended: true, status: "cancelled" });
      expect((await account(tx, ana)).held).toBe(0);

      expect(await call(tx, mod, "select reported_suspended from public.admin_list_reports('resolved')")).toEqual([{ reported_suspended: true }]);
      expect(await call(tx, mod, "select display_name from public.admin_list_suspended()")).toEqual([{ display_name: "Beto" }]);
      expect((await audit(tx, mod)).slice(-2)).toEqual([
        { actor_name: "Mode", action: "user_suspended" },
        { actor_name: "Mode", action: "report_resolved" },
      ]);

      // Un reporte ya resuelto no se vuelve a resolver; levantar la suspensión.
      expect(await failure(tx, () => call(tx, mod, "select public.admin_resolve_report($1, 'dismissed')", [reportId]))).toContain("invalid_state");
      await call(tx, mod, "select public.admin_set_suspended($1, false, 'Apeló')", [beto]);
      expect(await call(tx, mod, "select * from public.admin_list_suspended()")).toEqual([]);
      expect(await failure(tx, () => call(tx, mod, "select public.admin_set_suspended($1, true)", [mod]))).toContain("invalid_target");
    });
  });

  it("resuelve disputas pagando o devolviendo", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      const mod = await person(tx, "Mode", "moderator");

      const dispute = async () => {
        const [{ id }] = await call<{ id: string }>(
          tx,
          ana,
          `select public.request_session($1, (select id from public.skills where slug = 'python'), ${NEXT_WEDNESDAY_15}, 60) as id`,
          [beto],
        );
        await call(tx, beto, "select public.respond_session($1, true, 'https://meet.jit.si/x')", [id]);
        await as(tx, null);
        await tx.query("update public.sessions set starts_at = now() - interval '3 hours' where id = $1", [id]);
        await call(tx, ana, "select public.open_dispute($1, 'No se conectó nunca')", [id]);
        return id;
      };

      const first = await dispute();
      const listed = await call<{ teacher_name: string; learner_name: string; dispute_reason: string; disputed_by_teacher: boolean }>(
        tx,
        mod,
        "select teacher_name, learner_name, dispute_reason, disputed_by_teacher from public.admin_list_disputes()",
      );
      expect(listed).toEqual([{ teacher_name: "Beto", learner_name: "Ana", dispute_reason: "No se conectó nunca", disputed_by_teacher: false }]);
      await call(tx, mod, "select public.admin_settle_dispute($1, false, 'Sin pruebas de la clase')", [first]);
      expect(await account(tx, ana)).toEqual({ balance: 120, held: 0 });

      const second = await dispute();
      await call(tx, mod, "select public.admin_settle_dispute($1, true)", [second]);
      expect(await account(tx, ana)).toEqual({ balance: 60, held: 0 });
      expect(await account(tx, beto)).toEqual({ balance: 180, held: 0 });
      expect(await failure(tx, () => call(tx, mod, "select public.admin_settle_dispute($1, true)", [second]))).toContain("invalid_state");
      expect((await audit(tx, mod)).map((a) => a.action).slice(-2)).toEqual(["dispute_refunded", "dispute_paid"]);
    });
  });

  it("aprueba o rechaza dominios de universidades nuevas", async () => {
    await inRollback(db, async (tx) => {
      const adm = await person(tx, "Admi", "admin");
      await as(tx, null);
      const { rows } = await tx.query<{ id: string }>(
        "insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), 'zoe@nueva.edu.ar', now()) returning id",
      );
      const zoe = rows[0].id;
      await tx.query(
        "insert into public.affiliations (user_id, email, email_domain, status) values ($1, 'zoe@alumnos.nueva.edu.ar', 'alumnos.nueva.edu.ar', 'pending_domain')",
        [zoe],
      );
      await tx.query("insert into public.domain_requests (domain, requested_by, university_name) values ('alumnos.nueva.edu.ar', $1, 'Universidad Nueva')", [zoe]);
      await tx.query("insert into public.domain_requests (domain, requested_by, university_name) values ('otra.edu.ar', $1, 'Otra')", [zoe]);

      const pending = await call<{ domain: string; requests: number; pending_people: number }>(
        tx,
        adm,
        "select domain, requests, pending_people from public.admin_list_domain_requests()",
      );
      expect(pending).toEqual([
        { domain: "alumnos.nueva.edu.ar", requests: 1, pending_people: 1 },
        { domain: "otra.edu.ar", requests: 1, pending_people: 0 },
      ]);

      const [{ n }] = await call<{ n: number }>(
        tx,
        adm,
        "select public.admin_approve_domain_request('alumnos.nueva.edu.ar', (select id from public.institutions where slug = 'uba')) as n",
      );
      expect(n).toBe(1);
      await call(tx, adm, "select public.admin_reject_domain_request('otra.edu.ar', 'No es una universidad')");
      expect(await call(tx, adm, "select * from public.admin_list_domain_requests()")).toEqual([]);

      await as(tx, null);
      const { rows: aff } = await tx.query<{ status: string }>("select status from public.affiliations where user_id = $1", [zoe]);
      expect(aff).toEqual([{ status: "active" }]);
      expect((await audit(tx, adm)).map((a) => a.action).slice(-2)).toEqual(["domain_approved", "domain_rejected"]);
    });
  });
});
