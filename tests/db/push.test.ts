import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createAuthUser, createTestDatabase, errorOf, inRollback, type TestDb } from "./harness";

let db: TestDb;

beforeAll(async () => {
  db = await createTestDatabase();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const P256DH = "B" + "A".repeat(86);
const AUTH = "c".repeat(22);
const fcm = (id: string) => `https://fcm.googleapis.com/fcm/send/${id}`;

async function as(tx: TestDb, userId: string | null, role: "authenticated" | "service_role" | "anon" = "authenticated") {
  await tx.exec("reset role");
  await tx.query("select set_config('request.jwt.claims', '{}', true)");
  if (role === "service_role" || role === "anon") {
    await tx.exec(`set local role ${role}`);
    return;
  }
  if (!userId) return;
  await tx.exec("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
}

const save = (tx: TestDb, endpoint: string) => tx.query("select public.save_push_subscription($1, $2, $3)", [endpoint, P256DH, AUTH]);

async function targets(tx: TestDb, ids: string[]) {
  await as(tx, null, "service_role");
  const { rows } = await tx.query<{ user_id: string; endpoint: string }>("select user_id, endpoint from public.push_targets($1) order by endpoint", [ids]);
  return rows;
}

describe("suscripciones push", () => {
  it("cada persona guarda y borra las de sus dispositivos; si el dispositivo cambia de cuenta, pasa a la nueva", async () => {
    await inRollback(db, async (tx) => {
      const ana = await createAuthUser(tx);
      const beto = await createAuthUser(tx);
      await as(tx, ana);
      await save(tx, fcm("celular"));
      await save(tx, "https://updates.push.services.mozilla.com/wpush/v2/compu");
      await save(tx, fcm("celular")); // de nuevo: no se duplica
      expect((await targets(tx, [ana])).map((t) => t.endpoint)).toEqual([fcm("celular"), "https://updates.push.services.mozilla.com/wpush/v2/compu"]);

      await as(tx, beto);
      await save(tx, fcm("celular"));
      expect((await targets(tx, [ana, beto])).map((t) => [t.endpoint, t.user_id === beto ? "beto" : "ana"])).toEqual([
        [fcm("celular"), "beto"],
        ["https://updates.push.services.mozilla.com/wpush/v2/compu", "ana"],
      ]);

      // Beto no puede borrar el de Ana; Ana sí.
      await tx.query("select public.delete_push_subscription($1)", ["https://updates.push.services.mozilla.com/wpush/v2/compu"]);
      expect(await targets(tx, [ana])).toHaveLength(1);
      await as(tx, ana);
      await tx.query("select public.delete_push_subscription($1)", ["https://updates.push.services.mozilla.com/wpush/v2/compu"]);
      expect(await targets(tx, [ana])).toEqual([]);
    });
  });

  it("solo acepta servicios de push conocidos y claves con forma válida", async () => {
    await inRollback(db, async (tx) => {
      const ana = await createAuthUser(tx);
      await as(tx, ana);
      for (const endpoint of ["https://evil.example.com/push", "http://fcm.googleapis.com/fcm/send/x", "https://fcm.googleapis.com.evil.com/x", "https://169.254.169.254/latest"]) {
        await tx.exec("savepoint s");
        expect(await errorOf(save(tx, endpoint)), endpoint).toMatch(/invalid_subscription/);
        await tx.exec("rollback to savepoint s");
      }
      await tx.exec("savepoint s");
      expect(await errorOf(tx.query("select public.save_push_subscription($1, 'corta', $2)", [fcm("x"), AUTH]))).toMatch(/invalid_subscription/);
      await tx.exec("rollback to savepoint s");
      // Apple y Microsoft también.
      await save(tx, "https://web.push.apple.com/QGt7abc");
      await save(tx, "https://wns2-par02p.notify.windows.com/w/?token=abc");
    });
  });

  it("como mucho 10 dispositivos por persona", async () => {
    await inRollback(db, async (tx) => {
      const ana = await createAuthUser(tx);
      await as(tx, ana);
      for (let i = 0; i < 12; i++) await save(tx, fcm(`d${String(i).padStart(2, "0")}`));
      expect(await targets(tx, [ana])).toHaveLength(10);
    });
  });

  it("el resultado de los envíos limpia lo que ya no existe o falla seguido; se saltea a quien está suspendido", async () => {
    await inRollback(db, async (tx) => {
      const ana = await createAuthUser(tx);
      await as(tx, ana);
      await save(tx, fcm("ok"));
      await save(tx, fcm("borrada"));
      await save(tx, fcm("falla"));
      await as(tx, null, "service_role");
      await tx.query("select public.record_push_results($1, $2, $3)", [[fcm("ok")], [fcm("borrada")], [fcm("falla")]]);
      expect((await targets(tx, [ana])).map((t) => t.endpoint)).toEqual([fcm("falla"), fcm("ok")]);
      for (let i = 0; i < 4; i++) await tx.query("select public.record_push_results('{}', '{}', $1)", [[fcm("falla")]]);
      expect((await targets(tx, [ana])).map((t) => t.endpoint)).toEqual([fcm("ok")]);

      await as(tx, null);
      await tx.query("update public.profiles set suspended_at = now() where id = $1", [ana]);
      expect(await targets(tx, [ana])).toEqual([]);
    });
  });

  it("nadie lee la tabla ni usa las funciones del servidor; anon no guarda nada", async () => {
    await inRollback(db, async (tx) => {
      const ana = await createAuthUser(tx);
      await as(tx, ana);
      for (const sql of ["select * from public.push_subscriptions", "select * from public.push_targets(array[gen_random_uuid()])", "select public.record_push_results('{}', '{}', '{}')"]) {
        await tx.exec("savepoint s");
        expect(await errorOf(tx.query(sql)), sql).toMatch(/permission denied/i);
        await tx.exec("rollback to savepoint s");
      }
      await as(tx, null, "anon");
      expect(await errorOf(save(tx, fcm("x")))).toMatch(/permission denied/i);
    });
  });
});
