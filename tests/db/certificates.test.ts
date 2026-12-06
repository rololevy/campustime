import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createAuthUser, createTestDatabase, errorOf, inRollback, type TestDb } from "./harness";

let db: TestDb;

beforeAll(async () => {
  db = await createTestDatabase();
}, 60_000);

afterAll(async () => {
  await db?.close();
});

const unique = () => crypto.randomUUID().slice(0, 8);

type Certificate = {
  code: string;
  issued_at: string;
  data: {
    name: string;
    institutions: string[];
    total_minutes: number;
    sessions: number;
    learners: number;
    skills: { name: string; sessions: number; minutes: number }[];
  };
};

async function as(tx: TestDb, userId: string | null, role = "authenticated") {
  await tx.exec("reset role");
  await tx.query("select set_config('request.jwt.claims', '{}', true)");
  if (role === "anon") {
    await tx.exec("set local role anon");
    return;
  }
  if (!userId) return;
  await tx.exec("set local role authenticated");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
}

async function person(tx: TestDb, name: string): Promise<string> {
  await as(tx, null);
  const id = await createAuthUser(tx);
  await tx.query("update public.profiles set display_name = $2 where id = $1", [id, name]);
  await tx.query(
    `insert into public.affiliations (user_id, email, email_domain, institution_id, campus_id, campus_locked, status)
     select $1, $2, 'frgp.utn.edu.ar', c.institution_id, c.id, true, 'active'
       from public.campuses c join public.institutions i on i.id = c.institution_id
      where i.slug = 'utn' and c.slug = 'frgp'`,
    [id, `${unique()}@frgp.utn.edu.ar`],
  );
  return id;
}

async function lesson(tx: TestDb, teacher: string, learner: string, skill: string, minutes: number, status = "completed", daysAgo = 3) {
  await as(tx, null);
  await tx.query(
    `insert into public.sessions (teacher_id, learner_id, skill_id, starts_at, duration_minutes, status)
     select $1, $2, id, now() - make_interval(days => $5), $4, $6::public.session_status from public.skills where slug = $3`,
    [teacher, learner, skill, minutes, daysAgo, status],
  );
}

async function issue(tx: TestDb, who: string): Promise<Certificate> {
  await as(tx, who);
  const { rows } = await tx.query<Certificate>("select * from public.issue_teaching_certificate()");
  return rows[0];
}

describe("certificado de horas enseñadas", () => {
  it("sin clases dadas no hay nada que certificar", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      await lesson(tx, beto, ana, "python", 60); // Ana aprendió, no enseñó
      expect(await errorOf(issue(tx, ana))).toMatch(/nothing_to_certify/);
    });
  });

  it("suma solo las clases completadas que dio, por materia, sin nombrar a quién", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo Enseña");
      const lu = await person(tx, "Lu");
      const ana = await person(tx, "Ana");
      await lesson(tx, teo, lu, "python", 60);
      await lesson(tx, teo, lu, "python", 90, "completed", 2);
      await lesson(tx, teo, ana, "excel", 30);
      await lesson(tx, teo, ana, "excel", 60, "cancelled");
      await lesson(tx, teo, ana, "excel", 60, "refunded");
      await lesson(tx, lu, teo, "sql-y-bases-de-datos", 120); // Teo aprendió: no cuenta

      const certificate = await issue(tx, teo);
      expect(certificate.code).toMatch(/^[2-9A-HJ-NP-Z]{20}$/);
      expect(certificate.data).toMatchObject({
        name: "Teo Enseña",
        institutions: ["Universidad Tecnológica Nacional – Facultad Regional General Pacheco"],
        total_minutes: 180,
        sessions: 3,
        learners: 2,
        skills: [
          { name: "Python", sessions: 2, minutes: 150 },
          { name: "Excel", sessions: 1, minutes: 30 },
        ],
      });
      expect(JSON.stringify(certificate.data)).not.toContain("Lu");
    });
  });

  it("si nada cambió reutiliza el certificado; con una clase nueva emite otro", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo");
      const lu = await person(tx, "Lu");
      await lesson(tx, teo, lu, "python", 60);
      const first = await issue(tx, teo);
      expect((await issue(tx, teo)).code).toBe(first.code);

      await lesson(tx, teo, lu, "python", 60, "completed", 1);
      const second = await issue(tx, teo);
      expect(second.code).not.toBe(first.code);
      expect(second.data.total_minutes).toBe(120);
      await as(tx, null);
      expect((await tx.query("select 1 from public.teaching_certificates where user_id = $1", [teo])).rows).toHaveLength(2);
    });
  });

  it("cualquiera lo verifica con el código (sin importar guiones ni mayúsculas); la tabla no se lee directo", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo");
      const lu = await person(tx, "Lu");
      await lesson(tx, teo, lu, "python", 60);
      const { code } = await issue(tx, teo);
      const typed = `${code.slice(0, 5)}-${code.slice(5, 10)} ${code.slice(10)}`.toLowerCase();

      await as(tx, null, "anon");
      const found = await tx.query<{ code: string; data: { name: string } }>("select * from public.verify_teaching_certificate($1)", [typed]);
      expect(found.rows).toEqual([expect.objectContaining({ code, data: expect.objectContaining({ name: "Teo" }) })]);
      expect((await tx.query("select * from public.verify_teaching_certificate('NOEXISTE')")).rows).toEqual([]);
      await tx.exec("savepoint s");
      expect(await errorOf(tx.query("select * from public.teaching_certificates"))).toMatch(/permission denied/i);
      await tx.exec("rollback to savepoint s");
      expect(await errorOf(tx.query("select * from public.issue_teaching_certificate()"))).toMatch(/permission denied/i);
    });
  });

  it("al borrar la cuenta el certificado deja de verificarse", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo");
      const lu = await person(tx, "Lu");
      await lesson(tx, teo, lu, "python", 60);
      const { code } = await issue(tx, teo);
      await as(tx, null);
      await tx.query("delete from auth.users where id = $1", [teo]);
      expect((await tx.query("select * from public.verify_teaching_certificate($1)", [code])).rows).toEqual([]);
    });
  });

  it("la descarga de datos incluye los certificados", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo");
      const lu = await person(tx, "Lu");
      await lesson(tx, teo, lu, "python", 60);
      const { code } = await issue(tx, teo);
      await as(tx, teo);
      const { rows } = await tx.query<{ data: { teaching_certificates: { code: string }[] } }>("select public.export_my_data() as data");
      expect(rows[0].data.teaching_certificates.map((c) => c.code)).toEqual([code]);
    });
  });
});
