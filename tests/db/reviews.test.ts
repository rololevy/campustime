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

async function person(tx: TestDb, name: string, accredited = true): Promise<string> {
  await as(tx, null);
  const email = `${unique()}@frba.utn.edu.ar`;
  const { rows } = await tx.query<{ id: string }>(
    "insert into auth.users (id, email, email_confirmed_at) values (gen_random_uuid(), $1, now()) returning id",
    [email],
  );
  const id = rows[0].id;
  await tx.query("update public.profiles set display_name = $2 where id = $1", [id, name]);
  if (accredited) {
    await tx.query(
      `insert into public.affiliations (user_id, email, email_domain, institution_id, status)
       select $1, $2, 'frba.utn.edu.ar', id, 'active' from public.institutions where slug = 'utn'`,
      [id, email],
    );
  }
  return id;
}

/** Sesión de Python ya completada (o en el estado indicado). */
async function session(tx: TestDb, teacher: string, learner: string, status = "completed"): Promise<string> {
  await as(tx, null);
  const { rows } = await tx.query<{ id: string }>(
    `insert into public.sessions (teacher_id, learner_id, skill_id, starts_at, duration_minutes, status, paid, completed_at)
     select $1, $2, id, now() - interval '1 day', 60, $3::public.session_status, $3 = 'completed', case when $3 = 'completed' then now() end
     from public.skills where slug = 'python'
     returning id`,
    [teacher, learner, status],
  );
  return rows[0].id;
}

async function review(tx: TestDb, who: string, sessionId: string, rating: number, comment: string | null = null) {
  await as(tx, who);
  await tx.query("select public.submit_review($1, $2, $3)", [sessionId, rating, comment]);
}

type Visible = { rating: number; comment: string | null; reviewee_role: string; reviewer_name: string; skill_name: string };

async function publicReviews(tx: TestDb, viewer: string, about: string): Promise<Visible[]> {
  await as(tx, viewer);
  const { rows } = await tx.query<Visible>(
    "select rating, comment, reviewee_role, reviewer_name, skill_name from public.list_member_reviews($1)",
    [about],
  );
  return rows;
}

describe("reseñas", () => {
  it("son doble ciego: se publican cuando califican las dos personas", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo");
      const lu = await person(tx, "Lu");
      const caro = await person(tx, "Caro");
      const s = await session(tx, teo, lu);

      await review(tx, lu, s, 5, "  Explica muy claro  ");
      // Lu ve la suya; Teo y el resto todavía no.
      await as(tx, lu);
      expect((await tx.query("select rating, comment from public.reviews")).rows).toEqual([{ rating: 5, comment: "Explica muy claro" }]);
      expect(await publicReviews(tx, teo, teo)).toEqual([]);
      expect(await publicReviews(tx, caro, teo)).toEqual([]);
      await as(tx, teo);
      expect((await tx.query("select * from public.reviews")).rows).toEqual([]);

      await review(tx, teo, s, 4);
      expect(await publicReviews(tx, caro, teo)).toEqual([
        { rating: 5, comment: "Explica muy claro", reviewee_role: "teacher", reviewer_name: "Lu", skill_name: "Python" },
      ]);
      expect(await publicReviews(tx, teo, lu)).toEqual([
        { rating: 4, comment: null, reviewee_role: "learner", reviewer_name: "Teo", skill_name: "Python" },
      ]);
    });
  });

  it("si una sola persona califica, se publica al vencer el plazo, y después no se puede calificar", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo");
      const lu = await person(tx, "Lu");
      const s = await session(tx, teo, lu);
      await review(tx, lu, s, 3);
      expect(await publicReviews(tx, lu, teo)).toEqual([]);

      await as(tx, null);
      await tx.query("update public.sessions set completed_at = now() - interval '8 days' where id = $1", [s]);
      expect((await publicReviews(tx, lu, teo)).map((r) => r.rating)).toEqual([3]);
      expect(await failure(tx, () => review(tx, teo, s, 5))).toContain("review_closed");
    });
  });

  it("valida la sesión, la persona, la nota y que sea una sola vez", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo");
      const lu = await person(tx, "Lu");
      const caro = await person(tx, "Caro");
      const done = await session(tx, teo, lu);
      const pending = await session(tx, teo, lu, "accepted");

      expect(await failure(tx, () => review(tx, lu, pending, 5))).toContain("invalid_state");
      expect(await failure(tx, () => review(tx, caro, done, 5))).toContain("session_not_found");
      expect(await failure(tx, () => review(tx, lu, done, 6))).toContain("invalid_rating");
      expect(await failure(tx, () => review(tx, lu, done, 0))).toContain("invalid_rating");
      expect(await failure(tx, () => review(tx, lu, done, 4, "x".repeat(501)))).toContain("comment_too_long");
      await review(tx, lu, done, 4);
      expect(await failure(tx, () => review(tx, lu, done, 5))).toContain("already_reviewed");

      // Nadie escribe directo en la tabla.
      await as(tx, lu);
      expect(
        await failure(tx, () =>
          tx.query(
            "insert into public.reviews (session_id, reviewer_id, reviewee_id, reviewee_role, rating) values ($1, $2, $3, 'teacher', 5)",
            [done, lu, teo],
          ),
        ),
      ).toContain("permission denied");
    });
  });

  it("la calificación como docente aparece en la ficha y suma en la búsqueda", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo");
      const lu = await person(tx, "Lu");
      const ana = await person(tx, "Ana");
      await as(tx, null);
      await tx.query(
        "insert into public.user_skills (user_id, skill_id, direction) select unnest($1::uuid[]), id, 'teach' from public.skills where slug = 'python'",
        [[teo, ana]],
      );

      for (const rating of [5, 4]) {
        const s = await session(tx, teo, lu);
        await review(tx, lu, s, rating);
        await review(tx, teo, s, 5);
      }

      await as(tx, ana);
      const { rows: card } = await tx.query<{ m: { rating: number; reviews: number } }>("select public.get_member($1) as m", [teo]);
      expect(card[0].m).toMatchObject({ rating: 4.5, reviews: 2 });

      // Lu busca Python: Teo (4,5 ★ → +2 por calificación, +2 por 2 clases) queda antes que Ana (sin reseñas).
      await as(tx, lu);
      const { rows } = await tx.query<{ display_name: string; rating: string | null; reviews: number | null; score: number }>(
        "select display_name, rating, reviews, score from public.find_teachers((select id from public.skills where slug = 'python'))",
      );
      expect(rows).toEqual([
        { display_name: "Teo", rating: "4.5", reviews: 2, score: 4 + 2 + 2 + 2 },
        { display_name: "Ana", rating: null, reviews: 0, score: 4 + 2 },
      ]);
    });
  });

  it("exige estar acreditado para leer reseñas", async () => {
    await inRollback(db, async (tx) => {
      const teo = await person(tx, "Teo");
      const eli = await person(tx, "Eli", false);
      expect(await failure(tx, () => publicReviews(tx, eli, teo))).toContain("not_accredited");
      await as(tx, null);
      await tx.exec("set local role anon");
      expect(await failure(tx, () => tx.query("select * from public.reviews"))).toContain("permission denied");
    });
  });
});
