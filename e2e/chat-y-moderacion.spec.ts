import { expect, test } from "@playwright/test";

import { admin, apiAs, argentinaTime, createPerson, deleteCreatedPeople, signIn, skillId } from "./support/people";

test.afterAll(deleteCreatedPeople);

test("el chat entrega los mensajes en tiempo real", async ({ browser }) => {
  const teo = await createPerson("Teo Chat", { teaches: ["python"], available: true });
  const lu = await createPerson("Lu Chat");
  // El primer pedido de clase abre el chat.
  const { error } = await (await apiAs(lu)).rpc("request_session", {
    p_teacher_id: teo.id,
    p_skill_id: await skillId("python"),
    p_starts_at: argentinaTime(2, "10:00"),
    p_duration_minutes: 60,
  });
  expect(error).toBeNull();
  const { data: conversation } = await admin.from("conversations").select("id").or(`user_a.eq.${lu.id},user_b.eq.${lu.id}`).single();

  const learner = await signIn(browser, lu);
  const teacher = await signIn(browser, teo);
  await teacher.goto(`/mensajes/${conversation?.id}`);
  await learner.goto(`/mensajes/${conversation?.id}`);
  await expect(teacher.getByText("Todavía no se escribieron")).toBeVisible();
  // Esperar a que la suscripción de Teo esté activa: si no, el mensaje llegaría por el refresco de respaldo.
  await expect(teacher.locator('[data-realtime="conectado"]')).toBeVisible({ timeout: 30_000 });

  await learner.getByLabel("Tu mensaje").fill("Hola Teo, ¿vemos listas? https://example.com/guia");
  await learner.getByLabel("Tu mensaje").press("Enter");
  // Llega sin recargar y antes del refresco de respaldo (15 s): por Realtime.
  await expect(teacher.locator("ol[aria-label=Mensajes]")).toContainText("¿vemos listas?", { timeout: 10_000 });
  await expect(teacher.locator("ol[aria-label=Mensajes] a").first()).toHaveAttribute("rel", "nofollow noopener noreferrer");
});

test("reportar un mensaje y bloquear a la persona", async ({ browser }) => {
  const teo = await createPerson("Teo Molesto", { teaches: ["python"], available: true });
  const lu = await createPerson("Lu Reporta");
  const luApi = await apiAs(lu);
  await luApi.rpc("request_session", {
    p_teacher_id: teo.id,
    p_skill_id: await skillId("python"),
    p_starts_at: argentinaTime(2, "11:00"),
    p_duration_minutes: 60,
  });
  const { data: conversation } = await admin.from("conversations").select("id").or(`user_a.eq.${lu.id},user_b.eq.${lu.id}`).single();
  await (await apiAs(teo)).rpc("send_message", { p_conversation_id: conversation?.id, p_body: "Pasame el parcial resuelto" });

  const learner = await signIn(browser, lu);
  await learner.goto(`/mensajes/${conversation?.id}`);
  const bubble = learner.locator("ol[aria-label=Mensajes] li.group").filter({ hasText: "parcial resuelto" });
  await bubble.hover();
  await bubble.getByRole("button", { name: "Reportar mensaje" }).click();
  const dialog = learner.locator("dialog[open]");
  await dialog.getByLabel("Pide que le hagan trabajos o exámenes").check();
  await dialog.getByRole("button", { name: "Enviar reporte" }).click();
  await expect(dialog.getByRole("status")).toContainText("Gracias por avisar");
  const { data: reports } = await admin.from("reports").select("context, content_snapshot").eq("reporter_id", lu.id);
  expect(reports).toEqual([{ context: "message", content_snapshot: "Pasame el parcial resuelto" }]);
  await dialog.getByRole("button", { name: "Cerrar" }).click();

  // Bloquear desde el perfil: se cancela el pedido y deja de aparecer en la búsqueda.
  await learner.goto(`/personas/${teo.id}`);
  await learner.getByRole("button", { name: "Bloquear", exact: true }).click();
  await learner.getByRole("button", { name: "Sí, bloquear" }).click();
  await expect(learner.getByText("Bloqueaste a Teo Molesto")).toBeVisible();
  const { data: sessions } = await admin.from("sessions").select("status").eq("learner_id", lu.id);
  expect(sessions?.map((s) => s.status)).toEqual(["cancelled"]);
  await learner.goto(`/buscar?habilidad=${await skillId("python")}`);
  await expect(learner.getByRole("heading", { name: /Quién enseña Python/ })).toBeVisible();
  await expect(learner.getByRole("link", { name: "Teo Molesto", exact: true })).toHaveCount(0);

  // Del otro lado, el perfil de quien bloqueó no existe.
  const teacher = await signIn(browser, teo);
  await teacher.goto(`/personas/${lu.id}`);
  await expect(teacher.getByRole("heading", { name: "No encontramos esta página" })).toBeVisible();

  await admin.from("reports").delete().eq("reporter_id", lu.id);
});
