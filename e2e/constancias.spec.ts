import { expect, test } from "@playwright/test";

import { freshTotp } from "./support/mail-and-codes";
import { admin, balance, createPerson, deleteCreatedPeople, signIn } from "./support/people";

test.afterAll(deleteCreatedPeople);

const random = () => Math.random().toString(36).slice(2, 10);
/** Un PDF mínimo, distinto en cada corrida (la misma constancia no puede acreditar dos cuentas). */
const pdf = () => ({ name: "constancia.pdf", mimeType: "application/pdf", buffer: Buffer.from(`%PDF-1.4\n% constancia ${random()}\n%%EOF\n`) });
const filesOf = async (userId: string) => (await admin.storage.from("constancias").list(userId)).data?.map((f) => f.name) ?? [];

test("sin email institucional: sube una constancia, el panel la aprueba y queda acreditada", async ({ browser }) => {
  const lu = await createPerson("Lu Constancia", { accredited: false });
  const ada = await createPerson("Ada Revisa");
  await admin.rpc("grant_staff_role", { p_user_id: ada.id, p_role: "admin" });

  const page = await signIn(browser, lu);
  await page.goto("/inicio");
  await page.getByText("¿No tenés email institucional? Acreditate con una constancia").click();
  await page.getByLabel("Universidad", { exact: true }).selectOption({ label: "Universidad Nacional de Río Cuarto (UNRC)" });

  // Un archivo que dice ser PDF pero no lo es: lo frena el servidor y la universidad elegida no se pierde.
  await page.getByLabel("Tu constancia").setInputFiles({ name: "constancia.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html>no</html>") });
  await page.getByRole("button", { name: "Mandar la constancia" }).click();
  // (Scoped: Next.js tiene su propio role="alert" para anunciar cambios de página.)
  await expect(page.locator("details").getByRole("alert")).toContainText("Subí un PDF o una foto");
  await expect(page.getByLabel("Universidad", { exact: true })).toHaveValue(/[0-9a-f-]{36}/);
  expect(await filesOf(lu.id)).toEqual([]);

  await page.getByLabel("Tu constancia").setInputFiles(pdf());
  await page.getByRole("button", { name: "Mandar la constancia" }).click();
  await expect(page.locator("p").filter({ hasText: "Tu constancia está en revisión" })).toContainText("UNRC");
  expect(await filesOf(lu.id)).toHaveLength(1);

  // El panel (admin con el segundo paso) la ve con un link temporal y la aprueba.
  const panel = await signIn(browser, ada);
  await panel.goto("/admin/constancias");
  await panel.getByRole("button", { name: "Configurar la app autenticadora" }).click();
  await panel.getByText("¿No podés escanear?").click();
  const secret = (await panel.locator("code").innerText()).trim();
  await panel.getByLabel(/código de 6 números/).fill(await freshTotp(secret, new Set()));
  await panel.getByRole("button", { name: "Verificar" }).click();
  await expect(panel).toHaveURL(/\/admin\/constancias$/);

  const item = panel.locator("main li").filter({ has: panel.getByRole("heading", { name: "Lu Constancia" }) });
  await expect(item.getByRole("link", { name: /Ver la constancia \(PDF/ })).toHaveAttribute("href", /\/storage\/v1\/object\/sign\/constancias\//);
  await expect(item.getByRole("button", { name: "Rechazar" })).toBeDisabled();
  await item.getByRole("button", { name: "Aprobar y acreditar" }).click();
  await expect(panel.getByRole("status")).toContainText("Aprobaste la constancia");

  const { data: affiliation } = await admin
    .from("affiliations")
    .select("method, email, status, institutions(slug)")
    .eq("user_id", lu.id)
    .single();
  expect(affiliation).toEqual({ method: "document", email: null, status: "active", institutions: { slug: "unrc" } });
  expect(await balance(lu)).toEqual({ balance: 120, held: 0 });
  // El archivo se borra después de responder.
  await expect.poll(() => filesOf(lu.id), { timeout: 15_000 }).toEqual([]);

  await page.reload();
  await expect(page.getByText("✓ Acreditado")).toBeVisible();
  await expect(page.locator("main")).toContainText("UNRC (con constancia)");
  const { data: audit } = await admin.from("audit_log").select("action").eq("actor_id", ada.id).eq("target_id", lu.id);
  expect(audit).toEqual([{ action: "document_approved" }]);
});

test("se puede cancelar el pedido y el archivo se borra", async ({ browser }) => {
  const sol = await createPerson("Sol Cancela", { accredited: false });
  const page = await signIn(browser, sol);
  await page.goto("/inicio");
  await page.getByText("¿No tenés email institucional? Acreditate con una constancia").click();
  await page.getByLabel("Universidad", { exact: true }).selectOption({ label: "Universidad Tecnológica Nacional (UTN)" });
  // La UTN tiene sedes: hay que elegir una.
  await page.getByLabel("Sede").selectOption({ label: "Facultad Regional General Pacheco" });
  await page.getByLabel("Tu constancia").setInputFiles(pdf());
  await page.getByRole("button", { name: "Mandar la constancia" }).click();
  await expect(page.locator("p").filter({ hasText: "Tu constancia está en revisión" })).toContainText("UTN – Facultad Regional General Pacheco");

  await page.getByRole("button", { name: "Cancelar el pedido" }).click();
  await expect(page.getByText("¿No tenés email institucional? Acreditate con una constancia")).toBeVisible();
  const { data } = await admin.from("document_requests").select("status").eq("user_id", sol.id);
  expect(data).toEqual([{ status: "cancelled" }]);
  await expect.poll(() => filesOf(sol.id), { timeout: 15_000 }).toEqual([]);
});
