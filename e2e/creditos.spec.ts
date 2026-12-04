import { expect, test } from "@playwright/test";

import { freshTotp } from "./support/mail-and-codes";
import { admin, balance, createPerson, deleteCreatedPeople, signIn } from "./support/people";

test.afterAll(deleteCreatedPeople);

test("el panel ajusta créditos con motivo y la persona lo ve en su historial", async ({ browser }) => {
  const ada = await createPerson("Ada Ajusta");
  const lu = await createPerson("Lu Ajuste");
  await admin.rpc("grant_staff_role", { p_user_id: ada.id, p_role: "admin" });
  expect(await balance(lu)).toEqual({ balance: 120, held: 0 });

  const page = await signIn(browser, ada);
  await page.goto("/admin/creditos");
  await page.getByRole("button", { name: "Configurar la app autenticadora" }).click();
  await page.getByText("¿No podés escanear?").click();
  const secret = (await page.locator("code").innerText()).trim();
  await page.getByLabel(/código de 6 números/).fill(await freshTotp(secret, new Set()));
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page).toHaveURL(/\/admin\/creditos$/);

  // Por email exacto (el de ingreso), sin que se muestre.
  await page.getByLabel("Buscar por nombre o por email exacto").fill(lu.email);
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.locator("main")).not.toContainText(lu.email.split("@")[0]);
  await page.getByRole("link", { name: "Elegir a Lu Ajuste" }).click();
  const account = page.locator("section[aria-labelledby=cuenta]");
  await expect(account.getByRole("heading", { name: "Lu Ajuste" })).toBeVisible();

  await account.getByLabel("Créditos", { exact: true }).fill("1.5");
  await account.getByLabel(/Motivo/).fill("Clase del martes que no se registró");
  await account.getByRole("button", { name: "Ajustar…" }).click();
  await expect(account.getByText("¿Sumar 1,5 créditos a Lu Ajuste?")).toBeVisible();
  await account.getByRole("button", { name: "Sí, ajustar" }).click();
  await expect(account.getByRole("status")).toContainText("Saldo nuevo: 3,5 créditos");
  expect(await balance(lu)).toEqual({ balance: 210, held: 0 });

  // No se puede quitar más de lo disponible.
  await account.getByLabel("Quitar créditos").check();
  await account.getByLabel("Créditos", { exact: true }).fill("10");
  await account.getByLabel(/Motivo/).fill("Prueba de quitar de más");
  await account.getByRole("button", { name: "Ajustar…" }).click();
  await expect(account.getByText("Tiene menos disponible que eso")).toBeVisible();
  await account.getByRole("button", { name: "Sí, ajustar" }).click();
  await expect(account.getByRole("alert")).toContainText("No tiene tantos créditos disponibles");
  expect(await balance(lu)).toEqual({ balance: 210, held: 0 });

  // La persona lo ve con el motivo.
  const person = await signIn(browser, lu);
  await person.goto("/historial?ver=movimientos");
  const row = person.locator("main li").filter({ hasText: "Ajuste del equipo" });
  await expect(row).toContainText("Clase del martes que no se registró");
  await expect(row).toContainText("+1,5 créditos");

  const { data: audit } = await admin.from("audit_log").select("action, details").eq("actor_id", ada.id).eq("action", "credits_adjusted");
  expect(audit).toEqual([{ action: "credits_adjusted", details: { minutes: 90, reason: "Clase del martes que no se registró" } }]);
  await admin.from("audit_log").delete().eq("actor_id", ada.id);
  await admin.from("audit_log").delete().eq("target_id", ada.id);
});
