import { expect, test } from "@playwright/test";

import { admin, argentinaTime, createPerson, deleteCreatedPeople, skillId } from "./support/people";

test.afterAll(deleteCreatedPeople);

const PATH = "/api/jobs/recordatorios";
const SECRET = process.env.CRON_SECRET;

test("el cron recuerda las clases de mañana una sola vez y solo con el secreto", async ({ request }) => {
  test.skip(!SECRET, "Sin CRON_SECRET no corre el cron (en CI está configurado).");
  const teo = await createPerson("Teo Recuerda");
  const lu = await createPerson("Lu Recuerda");
  const { data: session, error } = await admin
    .from("sessions")
    .insert({
      teacher_id: teo.id,
      learner_id: lu.id,
      skill_id: await skillId("python"),
      starts_at: argentinaTime(1, "18:00"),
      duration_minutes: 60,
      status: "accepted",
      meeting_url: "https://meet.jit.si/campustime-recordatorio",
    })
    .select("id")
    .single();
  if (error) throw error;

  expect((await request.get(PATH)).status()).toBe(401);
  expect((await request.get(PATH, { headers: { authorization: "Bearer otro-secreto" } })).status()).toBe(401);

  const first = await request.get(PATH, { headers: { authorization: `Bearer ${SECRET}` } });
  expect(first.status()).toBe(200);
  const run = await first.json();
  expect(run).toMatchObject({ status: "ok", failed: 0 });
  expect(run.sessions).toBeGreaterThanOrEqual(1);
  expect(run.sent).toBeGreaterThanOrEqual(2);

  const marked = async () => (await admin.from("sessions").select("reminder_sent_at").eq("id", session.id).single()).data?.reminder_sent_at;
  const sentAt = await marked();
  expect(sentAt).toBeTruthy();

  // Si el cron corre de nuevo, esta clase no se vuelve a recordar.
  const second = await request.get(PATH, { headers: { authorization: `Bearer ${SECRET}` } });
  expect(second.status()).toBe(200);
  expect(await marked()).toBe(sentAt);
});
