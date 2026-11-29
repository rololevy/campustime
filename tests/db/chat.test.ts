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

/** Persona con nombre; acreditada salvo que se indique lo contrario. */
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

/** Un pedido de clase (insertado directo: lo que importa acá es que abre el chat). */
async function session(tx: TestDb, teacher: string, learner: string) {
  await as(tx, null);
  await tx.query(
    `insert into public.sessions (teacher_id, learner_id, skill_id, starts_at, duration_minutes)
     select $1, $2, id, now() + interval '3 days', 60 from public.skills where slug = 'python'`,
    [teacher, learner],
  );
}

async function conversationOf(tx: TestDb, one: string, other: string): Promise<string | undefined> {
  await as(tx, null);
  const { rows } = await tx.query<{ id: string }>(
    "select id from public.conversations where user_a = least($1::uuid, $2::uuid) and user_b = greatest($1::uuid, $2::uuid)",
    [one, other],
  );
  return rows[0]?.id;
}

async function send(tx: TestDb, from: string, conversationId: string, body: string) {
  await as(tx, from);
  await tx.query("select public.send_message($1, $2)", [conversationId, body]);
}

type Inbox = { other_name: string; last_body: string | null; last_from_me: boolean; unread: number };

async function inbox(tx: TestDb, userId: string): Promise<Inbox[]> {
  await as(tx, userId);
  const { rows } = await tx.query<Inbox>("select other_name, last_body, last_from_me, unread from public.list_conversations()");
  return rows;
}

async function unreadTotal(tx: TestDb, userId: string): Promise<number> {
  await as(tx, userId);
  const { rows } = await tx.query<{ n: number }>("select public.unread_messages_count() as n");
  return rows[0].n;
}

describe("chat", () => {
  it("el primer pedido de clase abre una única conversación por par", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      expect(await conversationOf(tx, ana, beto)).toBeUndefined();

      await session(tx, ana, beto);
      await session(tx, beto, ana); // al revés: misma conversación
      await as(tx, null);
      const { rows } = await tx.query("select id from public.conversations where $1 in (user_a, user_b)", [ana]);
      expect(rows).toHaveLength(1);
      expect(await inbox(tx, ana)).toEqual([{ other_name: "Beto", last_body: null, last_from_me: false, unread: 0 }]);
    });
  });

  it("los mensajes, la bandeja y los no leídos funcionan para las dos personas", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      await session(tx, ana, beto);
      const chat = (await conversationOf(tx, ana, beto)) as string;

      await send(tx, beto, chat, "  Hola, ¿te sirve el martes?  ");
      await send(tx, beto, chat, "Tengo parcial el jueves");
      expect(await unreadTotal(tx, ana)).toBe(2);
      expect(await inbox(tx, ana)).toEqual([{ other_name: "Beto", last_body: "Tengo parcial el jueves", last_from_me: false, unread: 2 }]);
      expect(await inbox(tx, beto)).toMatchObject([{ other_name: "Ana", last_from_me: true, unread: 0 }]);

      await as(tx, ana);
      await tx.query("select public.mark_conversation_read($1)", [chat]);
      expect(await unreadTotal(tx, ana)).toBe(0);

      await send(tx, ana, chat, "¡Dale!");
      expect(await unreadTotal(tx, beto)).toBe(1);
      expect(await unreadTotal(tx, ana)).toBe(0);

      await as(tx, beto);
      const { rows } = await tx.query<{ body: string }>("select body from public.messages where conversation_id = $1 order by created_at", [chat]);
      expect(rows.map((r) => r.body)).toEqual(["Hola, ¿te sirve el martes?", "Tengo parcial el jueves", "¡Dale!"]);
    });
  });

  it("nadie más ve ni escribe en la conversación", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      const caro = await person(tx, "Caro");
      await session(tx, ana, beto);
      const chat = (await conversationOf(tx, ana, beto)) as string;
      await send(tx, ana, chat, "Hola");

      await as(tx, caro);
      expect((await tx.query("select * from public.conversations")).rows).toEqual([]);
      expect((await tx.query("select * from public.messages")).rows).toEqual([]);
      expect(await failure(tx, () => send(tx, caro, chat, "Hola"))).toContain("conversation_not_found");
      expect(await inbox(tx, caro)).toEqual([]);

      // Tampoco se puede escribir directo en las tablas, ni siquiera participando.
      await as(tx, ana);
      expect(
        await failure(tx, () => tx.query("insert into public.messages (conversation_id, sender_id, body) values ($1, $2, 'x')", [chat, ana])),
      ).toContain("permission denied");
      expect(await failure(tx, () => tx.query("update public.conversations set user_a_read_at = now()"))).toContain("permission denied");

      await as(tx, null);
      await tx.exec("set local role anon");
      expect(await failure(tx, () => tx.query("select * from public.messages"))).toContain("permission denied");
    });
  });

  it("valida el texto y aplica topes de envío", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      await session(tx, ana, beto);
      const chat = (await conversationOf(tx, ana, beto)) as string;

      expect(await failure(tx, () => send(tx, ana, chat, "   "))).toContain("invalid_body");
      expect(await failure(tx, () => send(tx, ana, chat, "x".repeat(2001)))).toContain("invalid_body");

      await as(tx, null);
      await tx.query("update private.settings set value = 2 where key = 'message_max_per_minute'");
      await send(tx, ana, chat, "uno");
      await send(tx, ana, chat, "dos");
      expect(await failure(tx, () => send(tx, ana, chat, "tres"))).toContain("rate_limited");
    });
  });

  it("si una de las dos personas deja de estar acreditada, no se puede escribir", async () => {
    await inRollback(db, async (tx) => {
      const ana = await person(tx, "Ana");
      const beto = await person(tx, "Beto");
      await session(tx, ana, beto);
      const chat = (await conversationOf(tx, ana, beto)) as string;

      await as(tx, null);
      await tx.query("update public.profiles set suspended_at = now() where id = $1", [beto]);
      expect(await failure(tx, () => send(tx, ana, chat, "Hola"))).toContain("recipient_unavailable");
      expect(await failure(tx, () => send(tx, beto, chat, "Hola"))).toContain("not_accredited");
    });
  });
});
