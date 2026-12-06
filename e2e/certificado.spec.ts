import { readFile } from "node:fs/promises";

import { expect, test } from "@playwright/test";

import { admin, createPerson, deleteCreatedPeople, signIn, skillId } from "./support/people";

test.afterAll(deleteCreatedPeople);

test("quien enseñó descarga el certificado y cualquiera lo verifica con el código", async ({ browser }) => {
  const teo = await createPerson("Teo Certifica");
  const lu = await createPerson("Lu Aprende");
  await admin.from("sessions").insert({
    teacher_id: teo.id,
    learner_id: lu.id,
    skill_id: await skillId("python"),
    starts_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    duration_minutes: 90,
    status: "completed",
    paid: true,
    completed_at: new Date(Date.now() - 86_400_000).toISOString(),
  });

  // Teo lo descarga desde el historial.
  const page = await signIn(browser, teo);
  await page.goto("/historial");
  const card = page.locator("section[aria-labelledby=certificado]");
  await expect(card).toContainText("1 h 30 min");
  const [download] = await Promise.all([page.waitForEvent("download"), card.getByRole("link", { name: "Descargar el certificado (PDF)" }).click()]);
  expect(download.suggestedFilename()).toBe("certificado-horas-campustime.pdf");
  const pdf = await readFile((await download.path()) as string);
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

  const { data: certificates } = await admin.from("teaching_certificates").select("code").eq("user_id", teo.id);
  expect(certificates).toHaveLength(1);
  const code = certificates?.[0]?.code as string;

  // Cualquiera, sin cuenta, lo verifica escribiendo el código con guiones y en minúsculas.
  const visitor = await browser.newPage();
  await visitor.goto("/certificados");
  await visitor.getByLabel("Código de verificación").fill(code.match(/.{1,5}/g)?.join("-").toLowerCase() ?? code);
  await visitor.getByRole("button", { name: "Verificar" }).click();
  await expect(visitor).toHaveURL(new RegExp(`/certificados/${code}$`));
  await expect(visitor.getByRole("status")).toContainText("Certificado auténtico");
  await expect(visitor.getByRole("heading", { name: "Teo Certifica" })).toBeVisible();
  await expect(visitor.locator("main")).toContainText("enseñó 1 hora y 30 minutos en 1 clase a 1 persona");
  await expect(visitor.locator("main")).not.toContainText("Lu Aprende");

  await visitor.goto("/certificados/NOEXISTE");
  await expect(visitor.getByRole("heading", { name: "No encontramos ese certificado" })).toBeVisible();

  // Quien no enseñó no ve la tarjeta ni puede descargar uno.
  const learner = await signIn(browser, lu);
  await learner.goto("/historial");
  await expect(learner.locator("section[aria-labelledby=certificado]")).toHaveCount(0);
  const response = await learner.request.get("/historial/certificado");
  expect(response.status()).toBe(404);
});
