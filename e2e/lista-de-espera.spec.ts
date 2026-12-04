import { expect, test } from "@playwright/test";

import { freshTotp } from "./support/mail-and-codes";
import { admin, createPerson, deleteCreatedPeople, signIn } from "./support/people";

const emails: string[] = [];

test.afterAll(async () => {
  await admin.from("waitlist_entries").delete().in("email", emails);
  await deleteCreatedPeople();
});

test("el panel manda una tanda de invitaciones y saltea a quien ya tiene cuenta", async ({ browser }) => {
  const adm = await createPerson("Ada Admin");
  const member = await createPerson("Ya Registrada");
  await admin.rpc("grant_staff_role", { p_user_id: adm.id, p_role: "admin" });

  const suffix = Math.random().toString(36).slice(2, 8);
  const first = `e2e-lista-1-${suffix}@example.com`;
  const second = `e2e-lista-2-${suffix}@example.com`;
  emails.push(first, member.email, second);
  // Fechas viejas: son las primeras en la cola.
  const { error } = await admin.from("waitlist_entries").insert(
    emails.map((email, index) => ({
      email,
      university_name: "Universidad E2E",
      consent_version: "2026-12-02",
      wants_to_learn: "Álgebra",
      created_at: `2020-01-0${index + 1}T12:00:00Z`,
    })),
  );
  expect(error).toBeNull();

  const page = await signIn(browser, adm);
  await page.goto("/admin/lista-de-espera");
  await page.getByRole("button", { name: "Configurar la app autenticadora" }).click();
  await page.getByText("¿No podés escanear?").click();
  const secret = (await page.locator("code").innerText()).trim();
  await page.getByLabel(/código de 6 números/).fill(await freshTotp(secret, new Set()));
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page).toHaveURL(/\/admin\/lista-de-espera$/);

  await page.getByLabel("Cuántas").fill("2");
  await page.getByRole("button", { name: "Mandar invitaciones…" }).click();
  await expect(page.getByText("¿Mandar 2 invitaciones?")).toBeVisible();
  await page.getByRole("button", { name: "Sí, mandar" }).click();
  await expect(page.getByRole("status")).toContainText("Salieron 2 invitaciones.");

  const { data } = await admin.from("waitlist_entries").select("email, invited_at").in("email", emails);
  const invited = Object.fromEntries((data ?? []).map((row) => [row.email, row.invited_at !== null]));
  expect(invited).toEqual({ [first]: true, [member.email]: false, [second]: true });

  // Las métricas cargan para el equipo.
  await page.goto("/admin/metricas");
  await expect(page.getByRole("heading", { name: "Activación" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Semana a semana" }).getByRole("row")).toHaveCount(9);

  await admin.from("audit_log").delete().eq("actor_id", adm.id);
  await admin.from("audit_log").delete().eq("target_id", adm.id);
});
