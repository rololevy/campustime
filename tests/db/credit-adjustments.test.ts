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

/** Persona acreditada en la UTN (recibe el bono de bienvenida: 120 minutos). */
async function person(tx: TestDb, name: string, role?: "admin" | "moderator", loginEmail = `${unique()}@example.com`): Promise<string> {
  await as(tx, null);
  const { rows } = await tx.query<{ id: string }>(
    "insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), $1, now()) returning id",
    [loginEmail],
  );
  const id = rows[0].id;
  await tx.query("update public.profiles set display_name = $2 where id = $1", [id, name]);
  await tx.query(
    `insert into public.affiliations (user_id, email, email_domain, institution_id, status)
     select $1, $2, 'frba.utn.edu.ar', id, 'active' from public.institutions where slug = 'utn'`,
    [id, `${unique()}@frba.utn.edu.ar`],
  );
  if (role) await tx.query("select public.grant_staff_role($1, $2)", [id, role]);
  return id;
}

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

describe("ajuste de créditos", () => {
  it("solo admin con el segundo paso; nadie se ajusta a sí mismo", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const mod = await person(tx, "Mode", "moderator");
      const adm = await person(tx, "Admi", "admin");
      for (const sql of [
        "select * from public.admin_find_people('Ana')",
        `select public.admin_credit_account('${ana}')`,
        `select public.admin_adjust_credits('${ana}', 60, 'Corrección de prueba')`,
      ]) {
        expect(await failure(tx, () => call(tx, mod, sql))).toContain("forbidden");
        await as(tx, adm, "aal1");
        expect(await failure(tx, () => tx.query(sql))).toContain("mfa_required");
      }
      expect(await failure(tx, () => call(tx, adm, "select public.admin_adjust_credits($1, 60, 'Me regalo créditos')", [adm]))).toContain(
        "invalid_target",
      );
    });
  });

  it("busca por nombre (sin tildes) o por email exacto, sin mostrar emails", async () => {
    await inRollback(db, async (tx) => {
      const adm = await person(tx, "Admi", "admin");
      const lucia = await person(tx, "Lucía Gómez", undefined, "lucia.personal@example.com");
      await person(tx, "Luciano Pérez");

      const byName = await call<{ display_name: string }>(tx, adm, "select * from public.admin_find_people('gomez')");
      expect(byName.map((r) => r.display_name).sort()).toEqual(["Lucía Gómez"]);
      const partial = await call<{ display_name: string }>(tx, adm, "select * from public.admin_find_people('luci')");
      expect(partial.map((r) => r.display_name).sort()).toEqual(["Luciano Pérez", "Lucía Gómez"].sort());

      const byEmail = await call<Record<string, unknown>>(tx, adm, "select * from public.admin_find_people('Lucia.Personal@example.com')");
      expect(byEmail).toHaveLength(1);
      expect(byEmail[0]).toMatchObject({ user_id: lucia, display_name: "Lucía Gómez", institutions: "UTN", balance_minutes: 120 });
      expect(JSON.stringify(byEmail)).not.toContain("@");
      // Un email parcial no sirve para buscar.
      expect(await call(tx, adm, "select * from public.admin_find_people('@example.com')")).toEqual([]);
      expect(await call(tx, adm, "select * from public.admin_find_people('l')")).toEqual([]);
    });
  });

  it("suma y quita con motivo, por libro mayor, y queda en el registro", async () => {
    await inRollback(db, async (tx) => {
      const adm = await person(tx, "Admi", "admin");
      const ana = await person(tx, "Ana");

      const added = await call<{ r: { balance_minutes: number } }>(tx, adm, "select public.admin_adjust_credits($1, 90, '  Clase que no se registró  ') as r", [ana]);
      expect(added[0].r.balance_minutes).toBe(210);
      await call(tx, adm, "select public.admin_adjust_credits($1, -60, 'Bono duplicado por error')", [ana]);
      expect(await account(tx, ana)).toEqual({ balance: 150, held: 0 });

      const [{ a }] = await call<{ a: { movements: { kind: string; minutes: number; memo: string; incoming: boolean }[] } }>(
        tx,
        adm,
        "select public.admin_credit_account($1) as a",
        [ana],
      );
      // En la misma transacción tienen la misma hora: se comparan sin depender del orden.
      const adjustments = a.movements.filter((m) => m.kind === "adjustment").map((m) => [m.minutes, m.incoming, m.memo]);
      expect(adjustments.sort()).toEqual([
        [60, false, "Bono duplicado por error"],
        [90, true, "Clase que no se registró"],
      ]);

      await as(tx, null);
      const { rows: ledger } = await tx.query<{ total: number }>("select sum(balance_minutes)::int as total from public.credit_accounts");
      expect(ledger[0].total).toBe(0);
      const { rows: audit } = await tx.query<{ action: string; details: { minutes: number; reason: string } }>(
        "select action, details from public.audit_log where actor_id = $1 and action = 'credits_adjusted' order by id",
        [adm],
      );
      expect(audit.map((r) => r.details)).toEqual([
        { minutes: 90, reason: "Clase que no se registró" },
        { minutes: -60, reason: "Bono duplicado por error" },
      ]);
    });
  });

  it("valida el monto y el motivo, y no deja a nadie con menos que lo reservado", async () => {
    await inRollback(db, async (tx) => {
      const adm = await person(tx, "Admi", "admin");
      const ana = await person(tx, "Ana");
      for (const [minutes, error] of [
        [0, "invalid_amount"],
        [45, "invalid_amount"],
        [1230, "invalid_amount"],
        [-150, "insufficient_credits"],
      ] as const) {
        expect(await failure(tx, () => call(tx, adm, "select public.admin_adjust_credits($1, $2, 'Motivo válido')", [ana, minutes]))).toContain(error);
      }
      expect(await failure(tx, () => call(tx, adm, "select public.admin_adjust_credits($1, 60, 'ok')", [ana]))).toContain("reason_required");
      expect(await failure(tx, () => call(tx, adm, "select public.admin_adjust_credits($1, 60, repeat('a', 201))", [ana]))).toContain(
        "reason_too_long",
      );
      expect(
        await failure(tx, () => call(tx, adm, "select public.admin_adjust_credits(gen_random_uuid(), 60, 'Motivo válido')")),
      ).toContain("not_found");

      // Con 60 de sus 120 minutos reservados, se le pueden quitar como máximo 60.
      await as(tx, null);
      await tx.query("update public.credit_accounts set held_minutes = 60 where owner_id = $1", [ana]);
      expect(await failure(tx, () => call(tx, adm, "select public.admin_adjust_credits($1, -90, 'Motivo válido')", [ana]))).toContain(
        "insufficient_credits",
      );
      await call(tx, adm, "select public.admin_adjust_credits($1, -60, 'Motivo válido')", [ana]);
      expect(await account(tx, ana)).toEqual({ balance: 60, held: 60 });
    });
  });
});
