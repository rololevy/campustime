import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { freshTotp } from "./support/mail-and-codes";
import { admin, apiAs, argentinaTime, balance, createPerson, deleteCreatedPeople, signIn, skillId } from "./support/people";

test.afterAll(deleteCreatedPeople);

test("descargar los datos y borrar la cuenta devuelve las reservas de la otra persona", async ({ browser }) => {
  const ana = await createPerson("Ana Borra", { teaches: ["python"], available: true });
  const beto = await createPerson("Beto Queda");
  await (await apiAs(beto)).rpc("request_session", {
    p_teacher_id: ana.id,
    p_skill_id: await skillId("python"),
    p_starts_at: argentinaTime(2, "10:00"),
    p_duration_minutes: 60,
  });
  expect((await balance(beto)).held).toBe(60);

  const page = await signIn(browser, ana);
  await page.goto("/cuenta");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Descargar (JSON)" }).click()]);
  const data = JSON.parse(readFileSync((await download.path()) as string, "utf8"));
  expect(data.login.email).toBe(ana.email);
  expect(data.sessions[0]).toMatchObject({ role: "teacher", with: "Beto Queda", status: "requested" });

  await page.getByRole("button", { name: "Borrar mi cuenta…" }).click();
  const confirm = page.getByRole("button", { name: "Borrar mi cuenta para siempre" });
  await expect(confirm).toBeDisabled();
  await page.getByLabel(/Escribí BORRAR/).fill("borrar");
  await confirm.click();
  await expect(page).toHaveURL(/\/cuenta-borrada/);

  const { data: user } = await admin.auth.admin.getUserById(ana.id);
  expect(user?.user).toBeFalsy();
  expect((await balance(beto)).held).toBe(0);
  await page.goto("/inicio");
  await expect(page).toHaveURL(/\/ingresar/);
});

test("el panel pide verificación en dos pasos y permite resolver un reporte suspendiendo", async ({ browser }) => {
  const mod = await createPerson("Mora Moderadora");
  const ana = await createPerson("Ana Reporta");
  const beto = await createPerson("Beto Reportado");
  await admin.rpc("grant_staff_role", { p_user_id: mod.id, p_role: "moderator" });
  await (await apiAs(ana)).rpc("report_user", {
    p_user_id: beto.id,
    p_context: "profile",
    p_context_id: null,
    p_reason: "harassment",
    p_details: "Me insulta",
  });

  // Sin rol, el panel no existe.
  const anaPage = await signIn(browser, ana);
  await anaPage.goto("/admin");
  await expect(anaPage.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();

  // Con rol: primero configurar la app autenticadora.
  const page = await signIn(browser, mod);
  await page.goto("/admin/reportes");
  await expect(page).toHaveURL(/\/admin\/seguridad\?next=%2Fadmin%2Freportes/);
  await page.getByRole("button", { name: "Configurar la app autenticadora" }).click();
  await page.getByText("¿No podés escanear?").click();
  const secret = (await page.locator("code").innerText()).trim();
  const used = new Set<string>();
  await page.getByLabel(/código de 6 números/).fill(await freshTotp(secret, used));
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page).toHaveURL(/\/admin\/reportes$/);

  // Resolver el reporte suspendiendo a Beto.
  const card = page.locator("main li").filter({ hasText: "Me insulta" });
  await card.getByRole("button", { name: "Resolver y suspender…" }).click();
  await card.getByRole("button", { name: "Sí, resolver y suspender" }).click();
  await expect(page.locator("section[aria-labelledby=suspendidas]")).toContainText("Beto Reportado");
  const { data: profile } = await admin.from("profiles").select("suspended_at").eq("id", beto.id).single();
  expect(profile?.suspended_at).not.toBeNull();

  await page.goto("/admin/registro");
  await expect(page.locator("main")).toContainText("Suspendió una cuenta");

  await admin.from("reports").delete().eq("reporter_id", ana.id);
  await admin.from("audit_log").delete().eq("actor_id", mod.id);
});
