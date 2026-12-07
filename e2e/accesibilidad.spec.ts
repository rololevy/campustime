import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { freshTotp } from "./support/mail-and-codes";
import { admin, apiAs, argentinaTime, createPerson, deleteCreatedPeople, signIn, skillId } from "./support/people";

/**
 * Accesibilidad con axe (WCAG 2.1 A y AA) en todas las pantallas, con datos,
 * en modo claro y oscuro, y con los diálogos abiertos. Falla ante problemas
 * serios o críticos; los moderados y menores quedan en el log.
 */
test.afterAll(deleteCreatedPeople);

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** Analiza la página tal como está, en modo claro y en modo oscuro. */
async function analyze(page: Page, label: string): Promise<string[]> {
  const problems: string[] = [];
  // Sin transiciones: al cambiar de modo, axe mediría los colores a mitad de camino.
  await page.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important}" });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    for (const violation of violations) {
      const where = violation.nodes
        .slice(0, 3)
        .map((node) => {
          const contrast = node.any.find((check) => check.id === "color-contrast")?.data as { fgColor?: string; bgColor?: string; contrastRatio?: number } | undefined;
          return node.target.join(" ") + (contrast?.fgColor ? ` [${contrast.fgColor} sobre ${contrast.bgColor} = ${contrast.contrastRatio}]` : "");
        })
        .join(" | ");
      console.log(`[axe] ${label} (${colorScheme}) · ${violation.impact} · ${violation.id}: ${violation.help} → ${where}`);
      if (violation.impact === "serious" || violation.impact === "critical") problems.push(`${label} (${colorScheme}): ${violation.id}`);
    }
  }
  await page.emulateMedia({ colorScheme: "light" });
  return problems;
}

async function visit(page: Page, path: string): Promise<string[]> {
  await page.goto(path);
  await expect(page.locator("main")).toBeVisible();
  // Esperar a que termine el streaming (los "Cargando…" de Suspense).
  await expect(page.getByText("Cargando…")).toHaveCount(0);
  return analyze(page, path);
}

test("páginas públicas", async ({ page }) => {
  const problems: string[] = [];
  for (const path of ["/", "/ingresar", "/privacidad", "/terminos", "/cuenta-borrada", "/universidades", "/certificados", "/certificados/NOEXISTE"]) problems.push(...(await visit(page, path)));
  expect(problems).toEqual([]);
});

test("páginas de la app con datos y diálogos abiertos", async ({ browser }) => {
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
  // Un comentario sobre la plataforma (se ve en Comentarios y en el panel).
  await luApi.rpc("send_feedback", { p_kind: "idea", p_body: "Comentario de prueba de accesibilidad", p_page: "/inicio" });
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
    "/comentarios?desde=/inicio",
    // Último: el paso siguiente abre la confirmación de borrar la cuenta.
    "/cuenta",
  ]) {
    problems.push(...(await visit(page, path)));
  }

  // Diálogos y confirmaciones (incluyen los botones rojos).
  await page.getByRole("button", { name: "Borrar mi cuenta…" }).click();
  problems.push(...(await analyze(page, "/cuenta: confirmar borrado")));
  await page.goto(`/personas/${teo.id}`);
  await page.getByRole("button", { name: "Reportar", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  problems.push(...(await analyze(page, "/personas: reportar")));
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("button", { name: "Bloquear", exact: true }).click();
  problems.push(...(await analyze(page, "/personas: confirmar bloqueo")));

  const newcomer = await signIn(browser, nueva);
  problems.push(...(await visit(newcomer, "/bienvenida")));

  // Quien enseñó: la tarjeta del certificado en el historial y la página pública de verificación.
  const teacher = await signIn(browser, teo);
  problems.push(...(await visit(teacher, "/historial")));
  const { data: certificate } = await (await apiAs(teo)).rpc("issue_teaching_certificate");
  problems.push(...(await visit(teacher, `/certificados/${(certificate as { code: string }[])[0].code}`)));

  // Sin acreditar: el formulario para acreditarse con una constancia.
  const sinEmail = await signIn(browser, await createPerson("Sol Sin Email", { accredited: false }));
  problems.push(...(await visit(sinEmail, "/inicio")));
  await sinEmail.getByText("¿No tenés email institucional? Acreditate con una constancia").click();
  problems.push(...(await analyze(sinEmail, "/inicio: constancia")));

  expect(problems).toEqual([]);
});

test("panel del equipo", async ({ browser }) => {
  const mod = await createPerson("Mora Accesible");
  await admin.rpc("grant_staff_role", { p_user_id: mod.id, p_role: "admin" });
  // Alguien en la lista de espera, para ver la tabla y el formulario de invitaciones.
  const waiting = `e2e-accesible-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const pia = await createPerson("Pía Accesible");
  // Una constancia por revisar (sin archivo real: el panel avisa que no lo encuentra).
  const tomi = await createPerson("Tomi Constancia", { accredited: false });
  const { data: uba } = await admin.from("institutions").select("id").eq("slug", "uba").single();
  await admin.from("document_requests").insert({
    user_id: tomi.id,
    institution_id: uba?.id,
    file_path: `${tomi.id}/accesibilidad.pdf`,
    file_type: "application/pdf",
    file_size: 1000,
    file_sha256: Array.from({ length: 64 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join(""),
  });
  await admin.from("waitlist_entries").insert({ email: waiting, university_name: "Universidad E2E", consent_version: "2026-12-02" });
  const page = await signIn(browser, mod);
  const problems = await visit(page, "/admin/seguridad");

  await page.getByRole("button", { name: "Configurar la app autenticadora" }).click();
  await page.getByText("¿No podés escanear?").click();
  problems.push(...(await analyze(page, "/admin/seguridad: código")));
  const secret = (await page.locator("code").innerText()).trim();
  await page.getByLabel(/código de 6 números/).fill(await freshTotp(secret, new Set()));
  await page.getByRole("button", { name: "Verificar" }).click();
  await expect(page).toHaveURL(/\/admin$/);

  for (const path of ["/admin", "/admin/metricas", "/admin/reportes", "/admin/disputas", "/admin/comentarios", "/admin/dominios", "/admin/constancias", "/admin/registro", "/admin/lista-de-espera"]) {
    problems.push(...(await visit(page, path)));
  }
  await page.getByRole("button", { name: "Mandar invitaciones…" }).click();
  problems.push(...(await analyze(page, "/admin/lista-de-espera: confirmar tanda")));
  problems.push(...(await visit(page, `/admin/creditos?q=Pia&persona=${pia.id}`)));
  await page.getByLabel(/Motivo/).fill("Prueba de accesibilidad");
  await page.getByRole("button", { name: "Ajustar…" }).click();
  problems.push(...(await analyze(page, "/admin/creditos: confirmar ajuste")));
  await admin.from("waitlist_entries").delete().eq("email", waiting);
  await admin.from("feedback").delete().eq("body", "Comentario de prueba de accesibilidad");
  await admin.from("audit_log").delete().eq("target_id", mod.id);
  expect(problems).toEqual([]);
});
