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

type Where = { institution: string; campus?: string } | null;

/** Persona con nombre; acreditada en la institución/sede indicada (null = sin acreditar). */
async function person(tx: TestDb, name: string, where: Where): Promise<string> {
  await as(tx, null);
  const email = `${unique()}@example.edu.ar`;
  const { rows } = await tx.query<{ id: string }>(
    "insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), $1, now()) returning id",
    [email],
  );
  const id = rows[0].id;
  await tx.query("update public.profiles set display_name = $2 where id = $1", [id, name]);
  if (where) {
    await tx.query(
      `insert into public.affiliations (user_id, email, email_domain, institution_id, campus_id, status)
       select $1, $2, 'example.edu.ar', i.id, c.id, 'active'
       from public.institutions i
       left join public.campuses c on c.institution_id = i.id and c.slug = $4
       where i.slug = $3`,
      [id, email, where.institution, where.campus ?? null],
    );
  }
  return id;
}

async function skill(tx: TestDb, userId: string, slug: string, direction: "teach" | "learn", level: string | null = null) {
  await as(tx, null);
  await tx.query(
    "insert into public.user_skills (user_id, skill_id, direction, level) select $1, id, $3, $4 from public.skills where slug = $2",
    [userId, slug, direction, level],
  );
}

async function slot(tx: TestDb, userId: string) {
  await as(tx, null);
  await tx.query("insert into public.availability_slots (user_id, weekday, start_time, end_time) values ($1, 2, '18:00', '20:00')", [
    userId,
  ]);
}

type Row = {
  user_id: string;
  display_name: string;
  institution: string | null;
  campus: string | null;
  skills: { id: string; name: string; level: string | null }[];
  reciprocal: string[];
  same_campus: boolean;
  same_institution: boolean;
  has_availability: boolean;
  sessions_given: number;
  score: number;
};

async function findTeachers(tx: TestDb, me: string, skillSlug: string | null): Promise<Row[]> {
  await as(tx, me);
  const { rows } = await tx.query<Row>(
    "select * from public.find_teachers((select id from public.skills where slug = $1))",
    [skillSlug],
  );
  return rows;
}

/**
 * Escenario: yo (FRGP) quiero aprender Python y Física II, y enseño Inglés I.
 * - Ana (FRGP) enseña Python avanzado y tiene horarios.
 * - Beto (FRBA) enseña Python, sin horarios, y ya dio 2 sesiones.
 * - Caro (UBA) enseña Python y Física II, tiene horarios y quiere aprender Inglés I.
 * - Dani (suspendida) y Eli (sin acreditar) enseñan Python: no deben aparecer.
 */
async function scenario(tx: TestDb) {
  const me = await person(tx, "Yo", { institution: "utn", campus: "frgp" });
  await skill(tx, me, "python", "learn");
  await skill(tx, me, "fisica-2", "learn");
  await skill(tx, me, "ingles-1", "teach");

  const ana = await person(tx, "Ana", { institution: "utn", campus: "frgp" });
  await skill(tx, ana, "python", "teach", "avanzado");
  await slot(tx, ana);

  const beto = await person(tx, "Beto", { institution: "utn", campus: "frba" });
  await skill(tx, beto, "python", "teach");
  const learner = await person(tx, "Aprendiz", { institution: "utn", campus: "frba" });
  await as(tx, null);
  for (let i = 0; i < 2; i++) {
    await tx.query(
      `insert into public.sessions (teacher_id, learner_id, skill_id, starts_at, duration_minutes, status, paid)
       select $1, $2, id, now() - interval '10 days', 60, 'completed', true from public.skills where slug = 'python'`,
      [beto, learner],
    );
  }

  const caro = await person(tx, "Caro", { institution: "uba" });
  await skill(tx, caro, "python", "teach");
  await skill(tx, caro, "fisica-2", "teach");
  await skill(tx, caro, "ingles-1", "learn");
  await slot(tx, caro);

  const dani = await person(tx, "Dani", { institution: "utn", campus: "frgp" });
  await skill(tx, dani, "python", "teach");
  await as(tx, null);
  await tx.query("update public.profiles set suspended_at = now() where id = $1", [dani]);

  const eli = await person(tx, "Eli", null);
  await skill(tx, eli, "python", "teach");

  return { me, ana, beto, caro, dani, eli };
}

describe("find_teachers", () => {
  it("busca quién enseña una habilidad, con puntaje y motivos", async () => {
    await inRollback(db, async (tx) => {
      const { me, ana, beto, caro } = await scenario(tx);
      const rows = await findTeachers(tx, me, "python");

      expect(rows.map((r) => [r.display_name, r.score])).toEqual([
        ["Ana", 9], // 4 habilidad + 3 misma sede + 2 horarios
        ["Caro", 9], // 4 habilidad + 3 recíproco + 2 horarios
        ["Beto", 8], // 4 habilidad + 2 misma universidad + 2 sesiones dadas
      ]);

      const byId = new Map(rows.map((r) => [r.user_id, r]));
      expect(byId.get(ana)).toMatchObject({
        institution: "UTN",
        campus: "FRGP",
        same_campus: true,
        same_institution: true,
        has_availability: true,
        reciprocal: [],
        skills: [{ name: "Python", level: "avanzado" }],
      });
      expect(byId.get(beto)).toMatchObject({ campus: "FRBA", same_campus: false, same_institution: true, has_availability: false, sessions_given: 2 });
      expect(byId.get(caro)).toMatchObject({ institution: "UBA", campus: null, same_institution: false, reciprocal: ["Inglés I"] });
    });
  });

  it("sin habilidad, sugiere según todo lo que quiero aprender", async () => {
    await inRollback(db, async (tx) => {
      const { me } = await scenario(tx);
      const rows = await findTeachers(tx, me, null);
      expect(rows.map((r) => [r.display_name, r.score])).toEqual([
        ["Caro", 13], // enseña dos cosas que busco
        ["Ana", 9],
        ["Beto", 8],
      ]);
      expect(rows[0].skills.map((s) => s.name)).toEqual(["Física II", "Python"]);
    });
  });

  it("no me incluye a mí, ni a personas suspendidas o sin acreditar", async () => {
    await inRollback(db, async (tx) => {
      const { me, dani, eli } = await scenario(tx);
      const ids = (await findTeachers(tx, me, "python")).map((r) => r.user_id);
      expect(ids).not.toContain(dani);
      expect(ids).not.toContain(eli);
      expect(await findTeachers(tx, me, "ingles-1")).toEqual([]);
    });
  });

  it("los pesos se ajustan desde la configuración", async () => {
    await inRollback(db, async (tx) => {
      const { me } = await scenario(tx);
      await as(tx, null);
      await tx.query("update private.settings set value = 10 where key = 'match_weight_same_institution'");
      expect((await findTeachers(tx, me, "python")).map((r) => r.display_name)).toEqual(["Beto", "Ana", "Caro"]);
    });
  });

  it("exige estar acreditado y no es accesible sin sesión", async () => {
    await inRollback(db, async (tx) => {
      const { eli } = await scenario(tx);
      expect(await failure(tx, () => findTeachers(tx, eli, "python"))).toContain("not_accredited");

      await as(tx, null);
      await tx.exec("set local role anon");
      expect(await failure(tx, () => tx.query("select * from public.find_teachers(null)"))).toContain("permission denied");
    });
  });
});

describe("get_member", () => {
  async function member(tx: TestDb, me: string, id: string) {
    await as(tx, me);
    const { rows } = await tx.query<{ member: Record<string, unknown> | null }>("select public.get_member($1) as member", [id]);
    return rows[0].member;
  }

  it("devuelve la ficha pública sin el email", async () => {
    await inRollback(db, async (tx) => {
      const { me, caro } = await scenario(tx);
      const card = await member(tx, me, caro);
      expect(card).toMatchObject({
        display_name: "Caro",
        institution: "UBA",
        campus: null,
        teaches: [
          { name: "Física II", level: null },
          { name: "Python", level: null },
        ],
        learns: [{ name: "Inglés I" }],
        availability: [{ weekday: 2, start: "18:00", end: "20:00" }],
        sessions_given: 0,
      });
      expect(JSON.stringify(card)).not.toContain("@");
    });
  });

  it("no muestra personas suspendidas o sin acreditar, y exige estar acreditado", async () => {
    await inRollback(db, async (tx) => {
      const { me, ana, dani, eli } = await scenario(tx);
      expect(await member(tx, me, dani)).toBeNull();
      expect(await member(tx, me, eli)).toBeNull();
      expect(await failure(tx, () => member(tx, eli, ana))).toContain("not_accredited");
    });
  });
});
