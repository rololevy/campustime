import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createAuthUser, createTestDatabase, errorOf, inRollback, type TestDb } from "./harness";

let db: TestDb;

beforeAll(async () => {
  db = await createTestDatabase();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

async function as(tx: TestDb, userId: string, aal = "aal2") {
  await tx.exec("reset role");
  await tx.exec("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated", aal })]);
}

describe("admin_usage", () => {
  it("el equipo ve el tamaño de la base y las tablas más grandes", async () => {
    await inRollback(db, async (tx) => {
      const mod = await createAuthUser(tx);
      await tx.query("select public.grant_staff_role($1, 'moderator')", [mod]);
      await as(tx, mod);
      const { rows } = await tx.query<{ usage: { database_bytes: number; largest_tables: { name: string; bytes: number }[] } }>(
        "select public.admin_usage() as usage",
      );
      const usage = rows[0].usage;
      expect(usage.database_bytes).toBeGreaterThan(0);
      expect(usage.largest_tables.length).toBeGreaterThan(0);
      expect(usage.largest_tables.length).toBeLessThanOrEqual(5);
      const sizes = usage.largest_tables.map((t) => t.bytes);
      expect([...sizes].sort((a, b) => b - a)).toEqual(sizes);
    });
  });

  it("nadie más, y el equipo solo con el segundo paso", async () => {
    await inRollback(db, async (tx) => {
      const ana = await createAuthUser(tx);
      const mod = await createAuthUser(tx);
      await tx.query("select public.grant_staff_role($1, 'moderator')", [mod]);
      await as(tx, ana);
      await tx.exec("savepoint s");
      expect(await errorOf(tx.query("select public.admin_usage()"))).toMatch(/forbidden/);
      await tx.exec("rollback to savepoint s");
      await as(tx, mod, "aal1");
      expect(await errorOf(tx.query("select public.admin_usage()"))).toMatch(/mfa_required/);
    });
  });
});
