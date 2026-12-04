import { expect, test } from "@playwright/test";

import { freshTotp } from "./support/mail-and-codes";
import { admin, createPerson, deleteCreatedPeople, signIn } from "./support/people";

const authors: string[] = [];

test.afterAll(async () => {
  if (authors.length > 0) await admin.from("feedback").delete().in("user_id", authors);
  await deleteCreatedPeople();
});

test("una persona manda un comentario, el equipo responde y ella ve la respuesta", async ({ browser }) => {
  const lu = await createPerson("Lu Comenta");
  const mod = await createPerson("Mora Lee");
  authors.push(lu.id);
  await admin.rpc("grant_staff_role", { p_user_id: mod.id, p_role: "moderator" });
  const body = `En el celular no veo el botón de guardar horarios (${Math.random().toString(36).slice(2, 6)})`;

  // Desde el pie de cualquier pantalla, recordando cuál era.
  const page = await signIn(browser, lu);
  await page.goto("/buscar");
  await page.getByRole("link", { name: "Comentarios sobre la beta" }).click();
  await expect(page).toHaveURL(/\/comentarios\?desde=%2Fbuscar$/);
  await expect(page.getByText("Guardamos que lo mandaste desde /buscar")).toBeVisible();
  await page.getByLabel("Algo no funciona").check();
  await page.getByLabel("Contanos").fill(body);
  await page.getByRole("button", { name: "Mandar comentario" }).click();
  await expect(page.getByRole("status")).toContainText("¡Gracias!");
  await expect(page.getByLabel("Contanos")).toHaveValue("");
  const mine = page.locator("section[aria-labelledby=enviados] li").filter({ hasText: body });
  await expect(mine).toContainText("Nuevo");

  const { data: row } = await admin.from("feedback").select("kind, page, status").eq("user_id", lu.id).single();
  expect(row).toEqual({ kind: "problem", page: "/buscar", status: "new" });

  // El equipo lo lee y responde.
  const staff = await signIn(browser, mod);
  await staff.goto("/admin/comentarios");
  await staff.getByRole("button", { name: "Configurar la app autenticadora" }).click();
  await staff.getByText("¿No podés escanear?").click();
  const secret = (await staff.locator("code").innerText()).trim();
  await staff.getByLabel(/código de 6 números/).fill(await freshTotp(secret, new Set()));
  await staff.getByRole("button", { name: "Verificar" }).click();
  await expect(staff).toHaveURL(/\/admin\/comentarios$/);

  const card = staff.locator("main li").filter({ hasText: body });
  await expect(card).toContainText("Lu Comenta");
  await expect(card).toContainText("desde /buscar");
  await card.getByLabel(/Respuesta/).fill("¡Gracias! Ya lo arreglamos: probá de nuevo.");
  await card.getByRole("button", { name: "Resolver" }).click();
  await expect(card).toHaveCount(0);
  await staff.getByRole("link", { name: "Resueltos" }).click();
  await expect(staff.locator("main li").filter({ hasText: body })).toContainText("Respuesta de Mora Lee");

  // La persona ve la respuesta, sin el nombre de quien respondió.
  await page.reload();
  await expect(mine).toContainText("Resuelto");
  await expect(mine).toContainText("Respuesta del equipo");
  await expect(mine).toContainText("Ya lo arreglamos");
  await expect(mine).not.toContainText("Mora Lee");

  await admin.from("audit_log").delete().eq("actor_id", mod.id);
  await admin.from("audit_log").delete().eq("target_id", mod.id);
});
