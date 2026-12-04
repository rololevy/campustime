import { expect, test } from "@playwright/test";

import { codeFromMailpit } from "./support/mail-and-codes";
import { admin, createPerson, deleteCreatedPeople, LEGAL_VERSION } from "./support/people";

test.afterAll(deleteCreatedPeople);

test("sin sesión, las páginas privadas llevan al ingreso", async ({ page }) => {
  await page.goto("/sesiones");
  await expect(page).toHaveURL(/\/ingresar\?next=%2Fsesiones/);
  await page.goto("/comentarios");
  await expect(page).toHaveURL(/\/ingresar\?next=%2Fcomentarios/);
});

test("ingresa con el código del email y acepta los términos la primera vez", async ({ page }) => {
  const person = await createPerson("Ingreso E2E", { acceptedTerms: false });

  await page.goto("/inicio");
  await expect(page).toHaveURL(/\/ingresar/);
  await page.locator("#email").fill(person.email);
  await page.getByRole("button", { name: "Mandame un código" }).click();
  await page.locator("#code").fill(await codeFromMailpit(person.email));
  await page.getByRole("button", { name: "Ingresar" }).click();

  // Primera vez: consentimiento expreso antes de usar la app.
  await expect(page).toHaveURL(/\/bienvenida/);
  await page.getByLabel("Tengo 18 años o más.").check();
  await page.getByLabel(/Leí y acepto/).check();
  await page.getByRole("button", { name: "Aceptar y continuar" }).click();

  await expect(page).toHaveURL(/\/inicio/);
  await expect(page.getByRole("heading", { name: "¡Hola, Ingreso!" })).toBeVisible();
  const { data } = await admin.from("profiles").select("terms_version").eq("id", person.id).single();
  expect(data?.terms_version).toBe(LEGAL_VERSION);
});
