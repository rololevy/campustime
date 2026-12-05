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
const sha = (seed: string) => Array.from({ length: 64 }, (_, i) => "0123456789abcdef"[(seed.charCodeAt(i % seed.length) + i) % 16]).join("");

async function as(tx: TestDb, userId: string | null, aal: "aal1" | "aal2" = "aal2") {
  await tx.exec("reset role");
  await tx.query("select set_config('request.jwt.claims', '{}', true)");
  if (!userId) return;
  await tx.exec("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated", aal })]);
}

async function asService(tx: TestDb) {
  await tx.exec("reset role");
  await tx.exec("set local role service_role");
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

/** Persona sin acreditar (o acreditada en la UTN con `accredited`). */
async function person(tx: TestDb, name: string, opts: { accredited?: boolean; role?: "admin" | "moderator" } = {}): Promise<string> {
  await as(tx, null);
  const { rows } = await tx.query<{ id: string }>(
    "insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), $1, now()) returning id",
    [`${unique()}@example.com`],
  );
  const id = rows[0].id;
  await tx.query("update public.profiles set display_name = $2, role_type = 'estudiante' where id = $1", [id, name]);
  if (opts.accredited || opts.role) {
    await tx.query(
      `insert into public.affiliations (user_id, email, email_domain, institution_id, status)
       select $1, $2, 'frba.utn.edu.ar', id, 'active' from public.institutions where slug = 'utn'`,
      [id, `${unique()}@frba.utn.edu.ar`],
    );
  }
  if (opts.role) await tx.query("select public.grant_staff_role($1, $2)", [id, opts.role]);
  return id;
}

async function call<T = Record<string, unknown>>(tx: TestDb, who: string, sql: string, params: unknown[] = []) {
  await as(tx, who);
  return (await tx.query<T>(sql, params)).rows;
}

async function institution(tx: TestDb, slug: string): Promise<string> {
  await as(tx, null);
  return (await tx.query<{ id: string }>("select id from public.institutions where slug = $1", [slug])).rows[0].id;
}

/** Pide la acreditación con constancia y devuelve el id y la ruta del archivo. */
async function request(tx: TestDb, who: string, institutionId: string, file = sha(unique()), campusId: string | null = null) {
  const [row] = await call<{ id: string; file_path: string }>(
    tx,
    who,
    "select * from public.request_document_verification($1, $2, 'application/pdf', 120000, $3)",
    [institutionId, campusId, file],
  );
  return row;
}

describe("pedido con constancia", () => {
  it("lo pide quien no está acreditada; el archivo va a una carpeta propia", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const uba = await institution(tx, "uba");
      const row = await request(tx, ana, uba);
      expect(row.file_path).toBe(`${ana}/${row.id}.pdf`);
      const mine = await call<{ institution: string; status: string }>(tx, ana, "select institution, status from public.my_document_requests()");
      expect(mine).toEqual([{ institution: "UBA", status: "pending" }]);
    });
  });

  it("rechaza a quien ya está acreditada, un segundo pedido pendiente, datos inválidos y la misma constancia en otra cuenta", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      const caro = await person(tx, "Caro", { accredited: true });
      const uba = await institution(tx, "uba");
      const file = sha("misma-constancia");

      expect(await failure(tx, () => request(tx, caro, uba))).toContain("already_accredited");
      await request(tx, ana, uba, file);
      expect(await failure(tx, () => request(tx, ana, uba))).toContain("already_pending");
      expect(await failure(tx, () => request(tx, beto, uba, file))).toContain("duplicate_document");

      const call_ = (sql: string, params: unknown[]) => call(tx, beto, sql, params);
      const base = "select * from public.request_document_verification($1, $2, $3, $4, $5)";
      expect(await failure(tx, () => call_(base, [uba, null, "text/html", 100, sha("x")]))).toContain("invalid_file");
      expect(await failure(tx, () => call_(base, [uba, null, "application/pdf", 5_000_000, sha("x")]))).toContain("invalid_file");
      expect(await failure(tx, () => call_(base, [uba, null, "application/pdf", 100, "no-es-un-hash"]))).toContain("invalid_file");
      expect(await failure(tx, () => call_(base, [crypto.randomUUID(), null, "application/pdf", 100, sha("x")]))).toContain("invalid_institution");
      const utnCampus = (await tx.query<{ id: string }>(
        "select c.id from public.campuses c join public.institutions i on i.id = c.institution_id where i.slug = 'utn' limit 1",
      )).rows[0].id;
      expect(await failure(tx, () => call_(base, [uba, utnCampus, "application/pdf", 100, sha("x")]))).toContain("invalid_campus");
    });
  });

  it("como mucho cinco pedidos cada 30 días; cancelar libera el pendiente", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const uba = await institution(tx, "uba");
      for (let i = 0; i < 5; i++) {
        const row = await request(tx, ana, uba);
        await call(tx, ana, "select public.cancel_document_request($1)", [row.id]);
      }
      expect(await failure(tx, () => request(tx, ana, uba))).toContain("rate_limited");
    });
  });

  it("nadie lee la tabla directo ni cancela pedidos ajenos; anon no puede pedir", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      const row = await request(tx, ana, await institution(tx, "uba"));
      expect(await failure(tx, () => call(tx, ana, "select * from public.document_requests"))).toMatch(/permission denied/i);
      expect(await failure(tx, () => call(tx, beto, "select public.cancel_document_request($1)", [row.id]))).toContain("invalid_state");
      expect(await failure(tx, () => call(tx, ana, "select * from public.document_files_to_delete()"))).toMatch(/permission denied/i);
      await tx.exec("reset role");
      await tx.exec("set local role anon");
      expect(
        await failure(tx, () => tx.query("select * from public.request_document_verification(gen_random_uuid(), null, 'application/pdf', 1, $1)", [sha("a")])),
      ).toMatch(/permission denied/i);
    });
  });
});

describe("revisión del equipo", () => {
  it("solo admin con el segundo paso; nadie revisa su propio pedido", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const mod = await person(tx, "Mode", { role: "moderator" });
      const adm = await person(tx, "Admi", { role: "admin" });
      const row = await request(tx, ana, await institution(tx, "uba"));
      expect(await failure(tx, () => call(tx, mod, "select * from public.admin_list_document_requests()"))).toContain("forbidden");
      await as(tx, adm, "aal1");
      expect(await failure(tx, () => tx.query("select public.admin_review_document_request($1, true)", [row.id]))).toContain("mfa_required");

      // Un admin que pide su propia acreditación (otra cuenta suya, sin afiliación activa) no se la aprueba.
      await as(tx, null);
      await tx.query("delete from public.affiliations where user_id = $1", [adm]);
      const own = await request(tx, adm, await institution(tx, "uba"));
      expect(await failure(tx, () => call(tx, adm, "select public.admin_review_document_request($1, true)", [own.id]))).toContain("invalid_target");
    });
  });

  it("aprobar crea la afiliación sin email, da el bono y deja el archivo para borrar", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana Constancia");
      const adm = await person(tx, "Admi", { role: "admin" });
      const utn = await institution(tx, "utn");
      const frgp = (await tx.query<{ id: string }>("select id from public.campuses where institution_id = $1 and slug = 'frgp'", [utn])).rows[0].id;
      const row = await request(tx, ana, utn, sha("aprobada"), frgp);

      const listed = await call<{ id: string; display_name: string; institution: string; campus: string; file_path: string }>(
        tx,
        adm,
        "select id, display_name, institution, campus, file_path from public.admin_list_document_requests()",
      );
      expect(listed).toContainEqual({ id: row.id, display_name: "Ana Constancia", institution: "UTN", campus: "Facultad Regional General Pacheco", file_path: row.file_path });

      const [{ result }] = await call<{ result: { user_id: string; approved: boolean; institution: string } }>(
        tx,
        adm,
        "select public.admin_review_document_request($1, true) as result",
        [row.id],
      );
      expect(result).toMatchObject({ user_id: ana, approved: true, institution: "UTN" });

      await as(tx, null);
      const aff = await tx.query("select method, email, institution_id, campus_id, campus_locked, status from public.affiliations where user_id = $1", [ana]);
      expect(aff.rows).toEqual([{ method: "document", email: null, institution_id: utn, campus_id: frgp, campus_locked: true, status: "active" }]);
      const balance = await tx.query<{ b: number }>("select balance_minutes as b from public.credit_accounts where owner_id = $1", [ana]);
      expect(balance.rows[0].b).toBe(120);
      const audit = await tx.query<{ action: string }>("select action from public.audit_log where target_id = $1", [ana]);
      expect(audit.rows.map((r) => r.action)).toEqual(["document_approved"]);

      // Otra persona no puede usar la misma constancia.
      const beto = await person(tx, "Beto");
      expect(await failure(tx, () => request(tx, beto, utn, sha("aprobada")))).toContain("duplicate_document");

      // El archivo queda para borrar; al confirmarlo, desaparece la ruta.
      await asService(tx);
      const toDelete = await tx.query<{ id: string; file_path: string }>("select * from public.document_files_to_delete()");
      expect(toDelete.rows).toContainEqual({ id: row.id, file_path: row.file_path });
      await tx.query("select public.mark_document_files_deleted($1)", [[row.id]]);
      const after = await tx.query("select file_path, file_deleted_at is not null as deleted from public.document_requests where id = $1", [row.id]);
      expect(after.rows).toEqual([{ file_path: null, deleted: true }]);
    });
  });

  it("rechazar pide un motivo, que ve la persona, y no acredita", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const adm = await person(tx, "Admi", { role: "admin" });
      const row = await request(tx, ana, await institution(tx, "uba"));
      const review = (note: string | null) => call(tx, adm, "select public.admin_review_document_request($1, false, $2)", [row.id, note]);
      expect(await failure(tx, () => review(null))).toContain("reason_required");
      expect(await failure(tx, () => review("x".repeat(301)))).toContain("reason_too_long");
      await review("La constancia no muestra tu nombre.");
      expect(await failure(tx, () => review("Otra vez"))).toContain("invalid_state");

      const mine = await call<{ status: string; note: string }>(tx, ana, "select status, note from public.my_document_requests()");
      expect(mine).toEqual([{ status: "rejected", note: "La constancia no muestra tu nombre." }]);
      await as(tx, null);
      expect((await tx.query("select 1 from public.affiliations where user_id = $1", [ana])).rows).toEqual([]);
      // Puede volver a intentar.
      await request(tx, ana, await institution(tx, "uba"));
    });
  });

  it("lo que nadie revisó en 30 días vence; si se borra la cuenta, el pedido se cancela y el archivo queda para borrar", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      const uba = await institution(tx, "uba");
      const old = await request(tx, ana, uba);
      const gone = await request(tx, beto, uba);
      await as(tx, null);
      await tx.query("update public.document_requests set created_at = now() - interval '31 days' where id = $1", [old.id]);
      expect((await tx.query<{ n: number }>("select private.expire_document_requests() as n")).rows[0].n).toBe(1);

      await tx.query("delete from auth.users where id = $1", [beto]);
      const rows = await tx.query<{ id: string; status: string; user_id: string | null }>(
        "select id, status, user_id from public.document_requests where id = any($1) order by created_at",
        [[old.id, gone.id]],
      );
      expect(rows.rows).toEqual([
        { id: old.id, status: "expired", user_id: ana },
        { id: gone.id, status: "cancelled", user_id: null },
      ]);
      await asService(tx);
      const toDelete = (await tx.query<{ id: string }>("select id from public.document_files_to_delete()")).rows.map((r) => r.id);
      expect(toDelete).toEqual(expect.arrayContaining([old.id, gone.id]));
    });
  });

  it("el resumen del panel y la descarga de datos los incluyen", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const adm = await person(tx, "Admi", { role: "admin" });
      await request(tx, ana, await institution(tx, "uba"));
      const [{ overview }] = await call<{ overview: { documents_pending: number } }>(tx, adm, "select public.admin_overview() as overview");
      expect(overview.documents_pending).toBeGreaterThanOrEqual(1);
      const [{ data }] = await call<{ data: { document_requests: { institution: string; status: string }[] } }>(
        tx,
        ana,
        "select public.export_my_data() as data",
      );
      expect(data.document_requests).toEqual([expect.objectContaining({ institution: "Universidad de Buenos Aires", status: "pending" })]);
      expect(JSON.stringify(data.document_requests)).not.toContain(".pdf");
    });
  });
});
