import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { admin, apiAs, argentinaTime, createPerson, deleteCreatedPeople, signIn, skillId } from "./support/people";

/**
 * Accesibilidad con axe (WCAG 2.1 A y AA) en todas las pantallas, con datos.
 * Falla ante problemas serios o críticos; los moderados y menores se listan.
 */
test.afterAll(deleteCreatedPeople);

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function scan(page: Page, path: string): Promise<string[]> {
  await page.goto(path);
  await expect(page.locator("main")).toBeVisible();
  // Esperar a que termine el streaming (los "Cargando…" de Suspense).
  await expect(page.getByText("Cargando…")).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  for (const violation of violations) {
    const where = violation.nodes.slice(0, 3).map((node) => node.target.join(" ")).join(" | ");
    console.log(`[axe] ${path} · ${violation.impact} · ${violation.id}: ${violation.help} → ${where}`);
  }
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${path}: ${v.id} (${v.impact})`);
}

test("páginas públicas", async ({ page }) => {
  const problems: string[] = [];
  for (const path of ["/", "/ingresar", "/privacidad", "/terminos", "/cuenta-borrada"]) problems.push(...(await scan(page, path)));
  expect(problems).toEqual([]);
});

test("páginas de la app con datos", async ({ browser }) => {
  const teo = await createPerson("Teo Accesible", { teaches: ["python"], available: true });
  const lu = await createPerson("Lu Accesible", { learns: ["python"] });
  const nueva = await createPerson("Nueva Accesible", { acceptedTerms: false });
  // Una clase pedida (abre el chat), un mensaje y una clase completada en el historial.
  const luApi = await apiAs(lu);
  await luApi.rpc("request_session", {
    p_teacher_id: teo.id,
    p_skill_id: await skillId("python"),
    p_starts_at: argentinaTime(2, "10:00"),
    p_duration_minutes: 60,
  });
  const { data: conversation } = await admin.from("conversations").select("id").or(`user_a.eq.${lu.id},user_b.eq.${lu.id}`).single();
  await luApi.rpc("send_message", { p_conversation_id: conversation?.id, p_body: "Hola, ¿vemos listas?" });
  await admin.from("sessions").insert({
    teacher_id: teo.id,
    learner_id: lu.id,
    skill_id: await skillId("python"),
    starts_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    duration_minutes: 60,
    status: "completed",
    paid: true,
    completed_at: new Date(Date.now() - 86_400_000).toISOString(),
  });

  const page = await signIn(browser, lu);
  const problems: string[] = [];
  for (const path of [
    "/inicio",
    "/buscar",
    `/buscar?habilidad=${await skillId("python")}`,
    `/personas/${teo.id}`,
    "/sesiones",
    "/mensajes",
    `/mensajes/${conversation?.id}`,
    "/historial",
    "/historial?ver=movimientos",
    "/cuenta",
  ]) {
    problems.push(...(await scan(page, path)));
  }

  const newcomer = await signIn(browser, nueva);
  problems.push(...(await scan(newcomer, "/bienvenida")));

  await admin.rpc("grant_staff_role", { p_user_id: teo.id, p_role: "moderator" });
  const staff = await signIn(browser, teo);
  problems.push(...(await scan(staff, "/admin/seguridad")));
  await admin.from("audit_log").delete().eq("target_id", teo.id);

  expect(problems).toEqual([]);
});
