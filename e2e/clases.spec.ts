import { expect, test } from "@playwright/test";

import { admin, balance, createPerson, deleteCreatedPeople, signIn, skillId } from "./support/people";

test.afterAll(deleteCreatedPeople);

test("pedir, aceptar, confirmar, pagar y calificar una clase", async ({ browser }) => {
  const teo = await createPerson("Teo Enseña", { teaches: ["python"], available: true });
  const lu = await createPerson("Lu Aprende", { learns: ["python"] });
  const learner = await signIn(browser, lu);
  const teacher = await signIn(browser, teo);

  // Lu busca Python y le pide una clase de 1 hora a Teo.
  await learner.goto(`/buscar?habilidad=${await skillId("python")}`);
  await learner.getByRole("link", { name: "Ver el perfil de Teo Enseña" }).click();
  const form = learner.locator("section[aria-labelledby=pedir] form");
  await expect(form.getByLabel("Qué querés aprender")).toHaveValue(await skillId("python"));
  await form.getByLabel(/Mensaje/).fill("Quiero repasar listas");
  await form.getByRole("button", { name: "Pedir la clase" }).click();
  await expect(learner).toHaveURL(/\/sesiones\?pedida=1/);
  expect(await balance(lu)).toEqual({ balance: 120, held: 60 });

  // Teo ve el aviso, genera un link de Jitsi y acepta.
  await teacher.goto("/inicio");
  await expect(teacher.getByRole("link", { name: /1 sesión que necesita tu respuesta/ })).toBeVisible();
  await teacher.goto("/sesiones");
  const request = teacher.locator("section[aria-labelledby=grupo-action] li").first();
  await expect(request).toContainText("Quiero repasar listas");
  await request.getByRole("button", { name: "Generar link de Jitsi" }).click();
  await expect(request.getByLabel("Link de la videollamada")).toHaveValue(/^https:\/\/meet\.jit\.si\//);
  await request.getByRole("button", { name: "Aceptar" }).click();
  await expect(teacher.locator("section[aria-labelledby=grupo-upcoming]")).toContainText("Confirmada");

  // La clase "pasa": se corre al pasado. Teo confirma; después Lu confirma y se paga.
  const { data: session } = await admin.from("sessions").select("id").eq("learner_id", lu.id).single();
  await admin.from("sessions").update({ starts_at: new Date(Date.now() - 3 * 3_600_000).toISOString() }).eq("id", session?.id);
  await teacher.goto("/sesiones");
  await teacher.locator("section[aria-labelledby=grupo-action] li").first().getByRole("button", { name: "Sí, la clase se dio" }).click();
  await expect(teacher.locator("section[aria-labelledby=grupo-upcoming]")).toContainText("Esperando confirmación");

  await learner.goto("/sesiones");
  const toConfirm = learner.locator("section[aria-labelledby=grupo-action] li").first();
  await expect(toConfirm).toContainText("Teo Enseña confirmó que se dio");
  await toConfirm.getByRole("button", { name: "Sí, la clase se dio" }).click();

  // Lu califica (doble ciego) y la clase queda en el historial.
  const toRate = learner.locator("section[aria-labelledby=grupo-rate] li").first();
  await toRate.locator('label:has(input[value="5"])').click();
  await toRate.getByRole("button", { name: "Enviar reseña" }).click();
  await expect(learner.locator("section[aria-labelledby=grupo-past] li").first()).toContainText("Completada · usaste 1 crédito");
  expect(await balance(lu)).toEqual({ balance: 60, held: 0 });
  expect(await balance(teo)).toEqual({ balance: 180, held: 0 });
});

test("rechazar un pedido y cancelar otro devuelven la reserva", async ({ browser }) => {
  const teo = await createPerson("Teo Ocupado", { teaches: ["python"], available: true });
  const lu = await createPerson("Lu Paciente");
  const learner = await signIn(browser, lu);
  const teacher = await signIn(browser, teo);

  const ask = async () => {
    await learner.goto(`/personas/${teo.id}`);
    const form = learner.locator("section[aria-labelledby=pedir] form");
    await form.getByLabel("Duración").selectOption("30");
    await form.getByRole("button", { name: "Pedir la clase" }).click();
    await expect(learner).toHaveURL(/\/sesiones\?pedida=1/);
  };

  await ask();
  await teacher.goto("/sesiones");
  await teacher.locator("section[aria-labelledby=grupo-action] li").first().getByRole("button", { name: "No puedo" }).click();
  await expect(teacher.locator("section[aria-labelledby=grupo-action]")).toHaveCount(0);
  expect(await balance(lu)).toEqual({ balance: 120, held: 0 });

  await ask();
  const upcoming = learner.locator("section[aria-labelledby=grupo-upcoming] li").first();
  await upcoming.getByRole("button", { name: "Cancelar la clase" }).click();
  await upcoming.getByRole("button", { name: "Sí, cancelar" }).click();
  await expect(learner.locator("section[aria-labelledby=grupo-upcoming]")).toHaveCount(0);
  expect(await balance(lu)).toEqual({ balance: 120, held: 0 });
});
