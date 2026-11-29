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

// --- Helpers (todos dentro de una transacción que se revierte) -------------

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

/** Persona acreditada en UTN-FRBA (recibe el bono de bienvenida). */
async function accredited(tx: TestDb): Promise<string> {
  await as(tx, null);
  const email = `${unique()}@frba.utn.edu.ar`;
  const { rows } = await tx.query<{ id: string }>(
    "insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), $1, now()) returning id",
    [email],
  );
  const id = rows[0].id;
  await tx.query(
    `insert into public.affiliations (user_id, email, email_domain, institution_id, status)
     select $1, $2, 'frba.utn.edu.ar', id, 'active' from public.institutions where slug = 'utn'`,
    [id, email],
  );
  return id;
}

/** Quien enseña Python y está disponible los miércoles de 14 a 18 (hora de Argentina). */
async function teacher(tx: TestDb): Promise<string> {
  const id = await accredited(tx);
  await as(tx, null);
  await tx.query(
    "insert into public.user_skills (user_id, skill_id, direction) select $1, id, 'teach' from public.skills where slug = 'python'",
    [id],
  );
  await tx.query("insert into public.availability_slots (user_id, weekday, start_time, end_time) values ($1, 3, '14:00', '18:00')", [id]);
  return id;
}

/** Un miércoles a las 15:00 de Argentina, dentro de 1 a 2 semanas. */
const NEXT_WEDNESDAY_15 = `(date_trunc('week', now() at time zone 'America/Argentina/Buenos_Aires') + interval '9 days 15 hours') at time zone 'America/Argentina/Buenos_Aires'`;

async function request(tx: TestDb, learner: string, teacherId: string, opts: { start?: string; minutes?: number } = {}) {
  await as(tx, learner);
  const { rows } = await tx.query<{ id: string }>(
    `select public.request_session($1, (select id from public.skills where slug = 'python'), ${opts.start ?? NEXT_WEDNESDAY_15}, $2, 'Hola') as id`,
    [teacherId, opts.minutes ?? 60],
  );
  return rows[0].id;
}

async function account(tx: TestDb, userId: string) {
  await as(tx, null);
  const { rows } = await tx.query<{ balance: number; held: number }>(
    "select balance_minutes as balance, held_minutes as held from public.credit_accounts where owner_id = $1",
    [userId],
  );
  return rows[0];
}

async function status(tx: TestDb, sessionId: string) {
  await as(tx, null);
  const { rows } = await tx.query<{ status: string; paid: boolean }>("select status, paid from public.sessions where id = $1", [sessionId]);
  return rows[0];
}

/** Lleva la sesión al pasado: ya terminó hace `hoursAgo` horas. */
async function finished(tx: TestDb, sessionId: string, hoursAgo = 1) {
  await as(tx, null);
  await tx.query(
    "update public.sessions set starts_at = now() - make_interval(hours => $2) - make_interval(mins => duration_minutes) where id = $1",
    [sessionId, hoursAgo],
  );
}

/** Invariantes del libro mayor: suma total cero y reservas = sesiones abiertas. */
async function checkInvariants(tx: TestDb) {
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

// --- Tests ----------------------------------------------------------------

describe("créditos", () => {
  it("al acreditarse se recibe el bono de bienvenida una sola vez", async () => {
    await inRollback(db, async (tx) => {
      const ana = await accredited(tx);
      expect(await account(tx, ana)).toEqual({ balance: 120, held: 0 });

      await tx.query("update public.affiliations set status = 'revoked' where user_id = $1", [ana]);
      await tx.query("update public.affiliations set status = 'active' where user_id = $1", [ana]);
      expect((await account(tx, ana)).balance).toBe(120);
      await checkInvariants(tx);
    });
  });

  it("nadie puede escribir saldos ni movimientos directamente", async () => {
    await inRollback(db, async (tx) => {
      const ana = await accredited(tx);
      await as(tx, ana);
      expect(await failure(tx, () => tx.query("update public.credit_accounts set balance_minutes = 99999"))).toMatch(/permission denied/i);
      expect(
        await failure(tx, () => tx.query("insert into public.credit_movements (kind, minutes) values ('adjustment', 600)")),
      ).toMatch(/permission denied/i);
      expect(await failure(tx, () => tx.query("select private.transfer(null, null, 60, 'adjustment')"))).toMatch(/permission denied/i);
    });
  });
});

describe("pedir una sesión", () => {
  it("reserva el costo y respeta todas las reglas", async () => {
    await inRollback(db, async (tx) => {
      const profe = await teacher(tx);
      const ana = await accredited(tx);

      const id = await request(tx, ana, profe);
      expect(await status(tx, id)).toEqual({ status: "requested", paid: false });
      expect(await account(tx, ana)).toEqual({ balance: 120, held: 60 });

      // Solo le quedan 60 minutos disponibles.
      await as(tx, ana);
      const tooMuch = await failure(tx, () => request(tx, ana, profe, { start: `${NEXT_WEDNESDAY_15} + interval '7 days'`, minutes: 90 }));
      expect(tooMuch).toMatch(/insufficient_credits/);

      // Mismo horario: conflicto.
      const overlap = await failure(tx, () => request(tx, ana, profe));
      expect(overlap).toMatch(/time_conflict/);
      await checkInvariants(tx);
    });
  });

  it("rechaza pedidos inválidos", async () => {
    await inRollback(db, async (tx) => {
      const profe = await teacher(tx);
      const ana = await accredited(tx);
      const cases: [string, () => Promise<unknown>, RegExp][] = [
        ["a sí misma", () => request(tx, profe, profe), /cannot_request_yourself/],
        ["fuera de la disponibilidad", () => request(tx, ana, profe, { start: `${NEXT_WEDNESDAY_15} + interval '4 hours'` }), /outside_availability/],
        ["en el pasado", () => request(tx, ana, profe, { start: "now() - interval '1 day'" }), /invalid_start/],
        ["duración inválida", () => request(tx, ana, profe, { minutes: 45 }), /invalid_duration/],
      ];
      for (const [label, run, expected] of cases) {
        expect(await failure(tx, run), label).toMatch(expected);
      }

      // Habilidad que no enseña.
      await as(tx, ana);
      const skill = await failure(tx, () =>
        tx.query(`select public.request_session($1, (select id from public.skills where slug = 'excel'), ${NEXT_WEDNESDAY_15}, 60)`, [profe]),
      );
      expect(skill).toMatch(/teacher_does_not_teach_skill/);

      // Sin acreditación no se puede pedir.
      await as(tx, null);
      const { rows } = await tx.query<{ id: string }>(
        "insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), $1, now()) returning id",
        [`${unique()}@gmail.com`],
      );
      expect(await failure(tx, () => request(tx, rows[0].id, profe))).toMatch(/not_accredited/);
    });
  });
});

describe("ciclo de vida", () => {
  it("aceptar con link, confirmar quien aprende y pagar", async () => {
    await inRollback(db, async (tx) => {
      const profe = await teacher(tx);
      const ana = await accredited(tx);
      const id = await request(tx, ana, profe);

      await as(tx, ana);
      expect(await failure(tx, () => tx.query("select public.respond_session($1, true, 'https://meet.google.com/abc')", [id]))).toMatch(
        /session_not_found/,
      );
      await as(tx, profe);
      expect(await failure(tx, () => tx.query("select public.respond_session($1, true, 'no-es-un-link')", [id]))).toMatch(
        /invalid_meeting_url/,
      );
      await tx.query("select public.respond_session($1, true, 'https://meet.google.com/abc-defg-hij')", [id]);
      expect((await status(tx, id)).status).toBe("accepted");

      // No se puede confirmar antes de que termine.
      await as(tx, ana);
      expect(await failure(tx, () => tx.query("select public.confirm_session($1)", [id]))).toMatch(/session_not_finished/);

      await finished(tx, id);
      await as(tx, ana);
      await tx.query("select public.confirm_session($1)", [id]);
      expect(await status(tx, id)).toEqual({ status: "completed", paid: true });
      expect(await account(tx, ana)).toEqual({ balance: 60, held: 0 });
      expect(await account(tx, profe)).toEqual({ balance: 180, held: 0 });
      await checkInvariants(tx);
    });
  });

  it("rechazar o cancelar devuelve la reserva", async () => {
    await inRollback(db, async (tx) => {
      const profe = await teacher(tx);
      const ana = await accredited(tx);

      const rejected = await request(tx, ana, profe);
      await as(tx, profe);
      await tx.query("select public.respond_session($1, false)", [rejected]);
      expect((await status(tx, rejected)).status).toBe("rejected");

      const cancelled = await request(tx, ana, profe);
      await as(tx, ana);
      await tx.query("select public.cancel_session($1)", [cancelled]);
      expect((await status(tx, cancelled)).status).toBe("cancelled");
      expect(await account(tx, ana)).toEqual({ balance: 120, held: 0 });
      await checkInvariants(tx);
    });
  });

  it("tareas periódicas: vencer, autocompletar a las 72 h y devolver a los 7 días", async () => {
    await inRollback(db, async (tx) => {
      const profe = await teacher(tx);
      const ana = await accredited(tx);
      const beto = await accredited(tx);
      const caro = await accredited(tx);

      // Pedido sin respuesta por más de 48 h: vence.
      const stale = await request(tx, ana, profe);
      await as(tx, null);
      await tx.query("update public.sessions set created_at = now() - interval '49 hours' where id = $1", [stale]);

      // Quien enseña confirmó hace 73 h y nadie objetó: se paga.
      const auto = await request(tx, beto, profe, { start: `${NEXT_WEDNESDAY_15} + interval '1 hour'` });
      await as(tx, profe);
      await tx.query("select public.respond_session($1, true, 'https://meet.jit.si/x')", [auto]);
      await finished(tx, auto, 80);
      await as(tx, profe);
      await tx.query("select public.confirm_session($1)", [auto]);
      await as(tx, null);
      await tx.query("update public.sessions set teacher_confirmed_at = now() - interval '73 hours' where id = $1", [auto]);

      // Nadie confirmó en 8 días: se devuelve.
      const abandoned = await request(tx, caro, profe, { start: `${NEXT_WEDNESDAY_15} + interval '2 hours'` });
      await as(tx, profe);
      await tx.query("select public.respond_session($1, true, 'https://meet.jit.si/y')", [abandoned]);
      await finished(tx, abandoned, 8 * 24);

      await as(tx, null);
      await tx.query("select private.process_sessions()");
      expect((await status(tx, stale)).status).toBe("expired");
      expect(await status(tx, auto)).toEqual({ status: "completed", paid: true });
      expect((await status(tx, abandoned)).status).toBe("refunded");
      expect(await account(tx, ana)).toEqual({ balance: 120, held: 0 });
      expect(await account(tx, beto)).toEqual({ balance: 60, held: 0 });
      expect(await account(tx, caro)).toEqual({ balance: 120, held: 0 });
      await checkInvariants(tx);
    });
  });

  it("disputa: moderación decide pagar o devolver", async () => {
    await inRollback(db, async (tx) => {
      const profe = await teacher(tx);
      const ana = await accredited(tx);
      const id = await request(tx, ana, profe);
      await as(tx, profe);
      await tx.query("select public.respond_session($1, true, 'https://meet.jit.si/z')", [id]);
      await finished(tx, id);

      await as(tx, ana);
      expect(await failure(tx, () => tx.query("select public.open_dispute($1, 'no')", [id]))).toMatch(/reason_required/);
      await tx.query("select public.open_dispute($1, 'La otra persona no se conectó nunca.')", [id]);
      expect((await status(tx, id)).status).toBe("disputed");
      await as(tx, ana); // status() vuelve al superusuario
      expect(await failure(tx, () => tx.query("select public.admin_resolve_dispute($1, false)", [id]))).toMatch(/permission denied/i);

      await tx.exec("reset role");
      await tx.exec("set local role service_role");
      await tx.query("select public.admin_resolve_dispute($1, false)", [id]);
      expect((await status(tx, id)).status).toBe("refunded");
      expect(await account(tx, ana)).toEqual({ balance: 120, held: 0 });
      await checkInvariants(tx);
    });
  });

  it("tope semanal: la cuarta sesión del mismo par se completa sin pago", async () => {
    await inRollback(db, async (tx) => {
      const profe = await teacher(tx);
      const ana = await accredited(tx);
      await as(tx, null);
      await tx.query("update public.credit_accounts set balance_minutes = balance_minutes + 600 where owner_id = $1", [ana]);
      await tx.query("update public.credit_accounts set balance_minutes = balance_minutes - 600 where kind = 'system'");

      const paid: boolean[] = [];
      for (let i = 0; i < 4; i++) {
        const id = await request(tx, ana, profe, { start: `${NEXT_WEDNESDAY_15} + interval '${i} hours' - interval '1 hour'` });
        await as(tx, profe);
        await tx.query("select public.respond_session($1, true, 'https://meet.jit.si/p')", [id]);
        await finished(tx, id, 10 - i);
        await as(tx, ana);
        await tx.query("select public.confirm_session($1)", [id]);
        paid.push((await status(tx, id)).paid);
      }
      expect(paid).toEqual([true, true, true, false]);
      await checkInvariants(tx);
    });
  });
});

describe("donaciones", () => {
  it("se puede donar a otra persona acreditada, con tope mensual", async () => {
    await inRollback(db, async (tx) => {
      const ana = await accredited(tx);
      const beto = await accredited(tx);
      await as(tx, ana);
      await tx.query("select public.donate_credits($1, 60, 'Para que arranques')", [beto]);
      expect((await account(tx, ana)).balance).toBe(60);
      expect((await account(tx, beto)).balance).toBe(180);

      await as(tx, ana);
      expect(await failure(tx, () => tx.query("select public.donate_credits($1, 90)", [beto]))).toMatch(/insufficient_credits/);
      expect(await failure(tx, () => tx.query("select public.donate_credits($1, 30)", [ana]))).toMatch(/invalid_recipient/);
      expect(await failure(tx, () => tx.query("select public.donate_credits($1, 45)", [beto]))).toMatch(/invalid_amount/);

      await as(tx, null);
      await tx.query("update public.credit_accounts set balance_minutes = balance_minutes + 600 where owner_id = $1", [ana]);
      await tx.query("update public.credit_accounts set balance_minutes = balance_minutes - 600 where kind = 'system'");
      await as(tx, ana);
      await tx.query("select public.donate_credits($1, 240)", [beto]);
      expect(await failure(tx, () => tx.query("select public.donate_credits($1, 30)", [beto]))).toMatch(/donation_limit_reached/);
      await checkInvariants(tx);
    });
  });
});

describe("privacidad", () => {
  it("cada persona ve solo sus sesiones, su cuenta y sus movimientos", async () => {
    await inRollback(db, async (tx) => {
      const profe = await teacher(tx);
      const ana = await accredited(tx);
      const intruso = await accredited(tx);
      await request(tx, ana, profe);

      await as(tx, intruso);
      expect((await tx.query("select 1 from public.sessions")).rows).toHaveLength(0);
      const accounts = await tx.query<{ owner_id: string }>("select owner_id from public.credit_accounts");
      expect(accounts.rows.map((r) => r.owner_id)).toEqual([intruso]);
      const movements = await tx.query("select kind from public.credit_movements");
      expect(movements.rows).toEqual([{ kind: "welcome_bonus" }]);

      await as(tx, ana);
      expect((await tx.query("select 1 from public.sessions")).rows).toHaveLength(1);
      expect(
        await failure(tx, () => tx.query("update public.sessions set status = 'completed'")),
      ).toMatch(/permission denied/i);
    });
  });

  it("borrar una cuenta manda su saldo al fondo solidario y el libro sigue cuadrando", async () => {
    await inRollback(db, async (tx) => {
      const ana = await accredited(tx);
      await as(tx, null);
      await tx.query("delete from auth.users where id = $1", [ana]);
      const fund = await tx.query<{ balance: number }>(
        "select balance_minutes as balance from public.credit_accounts where kind = 'community_fund'",
      );
      expect(fund.rows[0].balance).toBeGreaterThanOrEqual(120);
      await checkInvariants(tx);
    });
  });
});
