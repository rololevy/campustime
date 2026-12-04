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

/** Persona con cuenta (no hace falta acreditarse para mandar comentarios). */
async function person(tx: TestDb, name: string, role?: "admin" | "moderator"): Promise<string> {
  await as(tx, null);
  const { rows } = await tx.query<{ id: string }>(
    "insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), $1, now()) returning id",
    [`${unique()}@example.com`],
  );
  await tx.query("update public.profiles set display_name = $2 where id = $1", [rows[0].id, name]);
  if (role) await tx.query("select public.grant_staff_role($1, $2)", [rows[0].id, role]);
  return rows[0].id;
}

async function call<T = Record<string, unknown>>(tx: TestDb, who: string, sql: string, params: unknown[] = []) {
  await as(tx, who);
  return (await tx.query<T>(sql, params)).rows;
}

type Mine = { id: string; kind: string; body: string; status: string; reply: string | null };
type Listed = Mine & { page: string | null; user_id: string | null; display_name: string; replier_name: string | null };

describe("comentarios", () => {
  it("cada persona manda y ve solo los suyos; la pantalla se guarda sin parámetros raros", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      await call(tx, ana, "select public.send_feedback('problem', '  No carga la búsqueda  ', '/buscar')");
      await call(tx, ana, "select public.send_feedback('idea', 'Modo oscuro automático', '/buscar?token=secreto')");
      await call(tx, beto, "select public.send_feedback('other', 'Hola equipo')");

      const mine = await call<Mine>(tx, ana, "select * from public.my_feedback()");
      expect(mine.map((f) => [f.kind, f.body, f.status])).toEqual([
        ["idea", "Modo oscuro automático", "new"],
        ["problem", "No carga la búsqueda", "new"],
      ]);

      // Nadie lee la tabla directo.
      expect(await failure(tx, () => call(tx, ana, "select * from public.feedback"))).toContain("permission denied");

      await as(tx, null);
      const pages = await tx.query<{ page: string | null }>("select page from public.feedback where user_id = $1 order by created_at, body", [ana]);
      expect(pages.rows.map((r) => r.page).sort()).toEqual(["/buscar", null].sort());
    });
  });

  it("valida el largo y limita a 10 por día", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      expect(await failure(tx, () => call(tx, ana, "select public.send_feedback('idea', 'hola')"))).toContain("too_short");
      expect(await failure(tx, () => call(tx, ana, "select public.send_feedback('idea', repeat('a', 2001))"))).toContain("too_long");
      for (let i = 0; i < 10; i++) await call(tx, ana, `select public.send_feedback('idea', 'Idea número ${i}')`);
      expect(await failure(tx, () => call(tx, ana, "select public.send_feedback('idea', 'Una más')"))).toContain("rate_limited");
      await as(tx, null);
      await tx.query("select set_config('request.jwt.claims', '{}', true)");
      expect(await failure(tx, () => tx.query("select public.send_feedback('idea', 'Sin sesión')"))).toContain("not_authenticated");
    });
  });

  it("el equipo los lee, cambia el estado y responde; queda en el registro", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const mod = await person(tx, "Mode", "moderator");
      await call(tx, ana, "select public.send_feedback('problem', 'No me llegan los mails', '/sesiones')");

      expect(await failure(tx, () => call(tx, ana, "select * from public.admin_list_feedback()"))).toContain("forbidden");
      await as(tx, mod, "aal1");
      expect(await failure(tx, () => tx.query("select * from public.admin_list_feedback()"))).toContain("mfa_required");

      const [item] = await call<Listed>(tx, mod, "select * from public.admin_list_feedback('new')");
      expect(item).toMatchObject({ kind: "problem", page: "/sesiones", display_name: "Ana", user_id: ana });

      const seen = await call<{ r: { notify: string | null; body: string } }>(tx, mod, "select public.admin_update_feedback($1, 'seen') as r", [item.id]);
      expect(seen[0].r).toEqual({ notify: null, body: "No me llegan los mails" });

      const replied = await call<{ r: { notify: string | null } }>(
        tx,
        mod,
        "select public.admin_update_feedback($1, 'done', '  Revisá la carpeta de spam; ya lo estamos viendo.  ') as r",
        [item.id],
      );
      expect(replied[0].r.notify).toBe(ana);

      expect(await call(tx, mod, "select count(*)::int as n from public.admin_list_feedback('new')")).toEqual([{ n: 0 }]);
      const [done] = await call<Listed>(tx, mod, "select * from public.admin_list_feedback('done')");
      expect(done).toMatchObject({ reply: "Revisá la carpeta de spam; ya lo estamos viendo.", replier_name: "Mode" });

      const [mine] = await call<Mine>(tx, ana, "select * from public.my_feedback()");
      expect(mine).toMatchObject({ status: "done", reply: "Revisá la carpeta de spam; ya lo estamos viendo." });
      expect(Object.keys(mine)).not.toContain("replier_name");

      const audit = await call<{ action: string }>(tx, mod, "select action from public.admin_list_audit() where action = 'feedback_replied'");
      expect(audit).toHaveLength(1);
      expect(await call(tx, mod, "select (public.admin_overview() ->> 'feedback_new')::int as n")).toEqual([{ n: 0 }]);
    });
  });

  it("entra en la descarga de datos y sobrevive al borrado de la cuenta sin identificación", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const mod = await person(tx, "Mode", "moderator");
      await call(tx, ana, "select public.send_feedback('idea', 'Sumar exportar a calendario')");

      const [{ data }] = await call<{ data: { feedback: { body: string }[]; profile: unknown } }>(tx, ana, "select public.export_my_data() as data");
      expect(data.feedback.map((f) => f.body)).toEqual(["Sumar exportar a calendario"]);
      expect(data.profile).toBeTruthy();

      await as(tx, null);
      await tx.query("delete from auth.users where id = $1", [ana]);
      const [item] = await call<Listed>(tx, mod, "select * from public.admin_list_feedback(null)");
      expect(item).toMatchObject({ body: "Sumar exportar a calendario", user_id: null, display_name: "Cuenta borrada" });
      // A una cuenta borrada no se le puede responder.
      expect(await failure(tx, () => call(tx, mod, "select public.admin_update_feedback($1, 'done', 'Gracias')", [item.id]))).toContain(
        "invalid_target",
      );
    });
  });
});
