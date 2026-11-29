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

/** Persona acreditada que enseña Python los miércoles de 14 a 18 (hora de Argentina). */
async function person(tx: TestDb, name: string): Promise<string> {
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
  return id;
}

const NEXT_WEDNESDAY_15 = `(date_trunc('week', now() at time zone 'America/Argentina/Buenos_Aires') + interval '9 days 15 hours') at time zone 'America/Argentina/Buenos_Aires'`;

async function request(tx: TestDb, learner: string, teacher: string) {
  await as(tx, learner);
  const { rows } = await tx.query<{ id: string }>(
    `select public.request_session($1, (select id from public.skills where slug = 'python'), ${NEXT_WEDNESDAY_15}, 60) as id`,
    [teacher],
  );
  return rows[0].id;
}

async function call(tx: TestDb, who: string, sql: string, params: unknown[] = []) {
  await as(tx, who);
  return tx.query(sql, params);
}

async function teacherNames(tx: TestDb, who: string): Promise<string[]> {
  const { rows } = await call(tx, who, "select display_name from public.find_teachers((select id from public.skills where slug = 'python')) order by display_name");
  return (rows as { display_name: string }[]).map((r) => r.display_name);
}

async function held(tx: TestDb, userId: string): Promise<number> {
  await as(tx, null);
  const { rows } = await tx.query<{ held: number }>("select held_minutes as held from public.credit_accounts where owner_id = $1", [userId]);
  return rows[0].held;
}

describe("bloqueos", () => {
  it("en las dos direcciones: búsqueda, ficha, pedidos, mensajes y regalos", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      const caro = await person(tx, "Caro");
      expect(await teacherNames(tx, ana)).toEqual(["Beto", "Caro"]);

      await request(tx, ana, beto); // abre el chat entre Ana y Beto
      await call(tx, beto, "select public.block_user($1)", [ana]);

      // Búsqueda: ninguno ve al otro.
      expect(await teacherNames(tx, ana)).toEqual(["Caro"]);
      expect(await teacherNames(tx, beto)).toEqual(["Caro"]);

      // Ficha: para Ana, Beto no existe; Beto ve a Ana marcada como bloqueada.
      const card = async (viewer: string, target: string) =>
        ((await call(tx, viewer, "select public.get_member($1) as m", [target])).rows[0] as { m: Record<string, unknown> | null }).m;
      expect(await card(ana, beto)).toBeNull();
      expect(await card(beto, ana)).toMatchObject({ display_name: "Ana", blocked_by_me: true });
      expect(await card(caro, ana)).toMatchObject({ blocked_by_me: false });

      // Pedidos, mensajes y regalos: en ninguna dirección.
      expect(await failure(tx, () => request(tx, ana, beto))).toContain("blocked");
      expect(await failure(tx, () => request(tx, beto, ana))).toContain("blocked");
      await as(tx, null);
      const { rows: conv } = await tx.query<{ id: string }>(
        "select id from public.conversations where user_a = least($1::uuid, $2::uuid) and user_b = greatest($1::uuid, $2::uuid)",
        [ana, beto],
      );
      expect(await failure(tx, () => call(tx, ana, "select public.send_message($1, 'hola')", [conv[0].id]))).toContain("blocked");
      expect(await failure(tx, () => call(tx, beto, "select public.donate_credits($1, 30)", [ana]))).toContain("blocked");

      // Quien bloqueó ve su lista; quien fue bloqueada no ve nada.
      expect((await call(tx, beto, "select display_name from public.list_blocked()")).rows).toEqual([{ display_name: "Ana" }]);
      expect((await call(tx, ana, "select * from public.blocks")).rows).toEqual([]);
      expect((await call(tx, ana, "select * from public.list_blocked()")).rows).toEqual([]);

      // Desbloquear lo vuelve todo a la normalidad.
      await call(tx, beto, "select public.unblock_user($1)", [ana]);
      expect(await teacherNames(tx, ana)).toEqual(["Beto", "Caro"]);
      await call(tx, ana, "select public.send_message($1, 'hola de nuevo')", [conv[0].id]);
    });
  });

  it("cancela las clases futuras pendientes entre las dos personas y devuelve las reservas", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      const caro = await person(tx, "Caro");
      const withBeto = await request(tx, ana, beto);
      await as(tx, null);
      await tx.query("update public.availability_slots set start_time = '10:00' where user_id = $1", [caro]);
      const withCaro = await call(tx, ana, `select public.request_session($1, (select id from public.skills where slug = 'python'), ${NEXT_WEDNESDAY_15} - interval '3 hours', 60) as id`, [caro]);
      expect(await held(tx, ana)).toBe(120);

      await call(tx, ana, "select public.block_user($1)", [beto]);
      await as(tx, null);
      const { rows } = await tx.query<{ id: string; status: string; cancelled_by: string }>(
        "select id, status, cancelled_by from public.sessions where id = any($1::uuid[])",
        [[withBeto, (withCaro.rows[0] as { id: string }).id]],
      );
      const byId = new Map(rows.map((r) => [r.id, r]));
      expect(byId.get(withBeto)).toMatchObject({ status: "cancelled", cancelled_by: ana });
      expect(byId.get((withCaro.rows[0] as { id: string }).id)?.status).toBe("requested");
      expect(await held(tx, ana)).toBe(60);
    });
  });

  it("no se puede bloquear a una misma ni a alguien inexistente, ni escribir la tabla directo", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      expect(await failure(tx, () => call(tx, ana, "select public.block_user($1)", [ana]))).toContain("invalid_target");
      expect(await failure(tx, () => call(tx, ana, "select public.block_user(gen_random_uuid())"))).toContain("invalid_target");
      expect(await failure(tx, () => call(tx, ana, "insert into public.blocks (blocker_id, blocked_id) values ($1, $2)", [ana, beto]))).toContain(
        "permission denied",
      );
    });
  });
});

describe("reportes", () => {
  it("se reporta un perfil, un mensaje o una reseña y se guarda la evidencia", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      const caro = await person(tx, "Caro");
      await request(tx, ana, beto);
      await as(tx, null);
      const { rows: conv } = await tx.query<{ id: string }>("select id from public.conversations where $1 in (user_a, user_b)", [ana]);
      const { rows: msg } = await call(tx, beto, "select public.send_message($1, 'Pasame el parcial resuelto y te pago') as id", [conv[0].id]);
      const messageId = (msg[0] as { id: string }).id;

      const report = (who: string, target: string, context: string, contextId: string | null, reason: string, details: string | null = null) =>
        call(tx, who, "select public.report_user($1, $2, $3, $4, $5) as id", [target, context, contextId, reason, details]);

      await report(ana, beto, "profile", null, "spam");
      await report(ana, beto, "message", messageId, "academic_dishonesty", "Me pidió hacerle el parcial");

      // Una reseña pública de Beto sobre Caro (sesión completada, plazo vencido).
      await as(tx, null);
      const { rows: s } = await tx.query<{ id: string }>(
        `insert into public.sessions (teacher_id, learner_id, skill_id, starts_at, duration_minutes, status, paid, completed_at)
         select $1, $2, id, now() - interval '10 days', 60, 'completed', true, now() - interval '9 days' from public.skills where slug = 'python' returning id`,
        [caro, beto],
      );
      await tx.query(
        "insert into public.reviews (session_id, reviewer_id, reviewee_id, reviewee_role, rating, comment) values ($1, $2, $3, 'teacher', 1, 'Pésima, no sabe nada')",
        [s[0].id, beto, caro],
      );
      const { rows: rv } = await tx.query<{ id: string }>("select id from public.reviews where session_id = $1", [s[0].id]);
      await report(ana, beto, "review", rv[0].id, "harassment"); // la ve porque es pública

      await as(tx, null);
      const { rows } = await tx.query("select context, reason, details, content_snapshot, status from public.reports where reporter_id = $1 order by created_at, context", [ana]);
      expect(rows).toEqual([
        { context: "profile", reason: "spam", details: null, content_snapshot: null, status: "open" },
        { context: "message", reason: "academic_dishonesty", details: "Me pidió hacerle el parcial", content_snapshot: "Pasame el parcial resuelto y te pago", status: "open" },
        { context: "review", reason: "harassment", details: null, content_snapshot: "Pésima, no sabe nada (1/5)", status: "open" },
      ]);
    });
  });

  it("valida el contexto, los duplicados y el tope diario, y nadie lee los reportes desde la app", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      const caro = await person(tx, "Caro");
      await request(tx, ana, beto);
      await as(tx, null);
      const { rows: conv } = await tx.query<{ id: string }>("select id from public.conversations where $1 in (user_a, user_b)", [ana]);
      const { rows: msg } = await call(tx, ana, "select public.send_message($1, 'hola') as id", [conv[0].id]);
      const anasMessage = (msg[0] as { id: string }).id;

      const report = (who: string, target: string, context: string, contextId: string | null, reason = "spam", details: string | null = null) =>
        call(tx, who, "select public.report_user($1, $2, $3, $4, $5)", [target, context, contextId, reason, details]);

      expect(await failure(tx, () => report(ana, ana, "profile", null))).toContain("invalid_target");
      // Un mensaje que no es de la persona reportada, o de un chat ajeno.
      expect(await failure(tx, () => report(ana, beto, "message", anasMessage))).toContain("invalid_context");
      expect(await failure(tx, () => report(caro, ana, "message", anasMessage))).toContain("invalid_context");
      expect(await failure(tx, () => report(ana, beto, "profile", anasMessage))).toContain("invalid_context");
      expect(await failure(tx, () => report(ana, beto, "profile", null, "other"))).toContain("details_required");

      await report(ana, beto, "profile", null);
      expect(await failure(tx, () => report(ana, beto, "profile", null))).toContain("already_reported");

      await as(tx, null);
      await tx.query("update private.settings set value = 1 where key = 'reports_max_per_day'");
      expect(await failure(tx, () => report(ana, caro, "profile", null))).toContain("rate_limited");

      expect(await failure(tx, () => call(tx, beto, "select * from public.reports"))).toContain("permission denied");
    });
  });
});
