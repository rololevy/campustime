import { expect, test } from "@playwright/test";

import { createPerson, deleteCreatedPeople, signIn } from "./support/people";

test.afterAll(deleteCreatedPeople);

// El "headless shell" que Playwright usa por defecto siempre niega las
// notificaciones; el Chromium completo (headless nuevo) las permite.
test.use({ channel: "chromium" });

type Shown = { title: string; body: string; tag: string; url?: string };

test("el service worker muestra los avisos push y solo lleva a rutas propias", async ({ browser, baseURL }) => {
  test.skip(!process.env.VAPID_PUBLIC_KEY, "Sin claves VAPID las notificaciones están apagadas (en CI están configuradas).");
  const origin = new URL(baseURL as string).origin;
  const lu = await createPerson("Lu Notificada");
  const page = await signIn(browser, lu);
  await page.context().grantPermissions(["notifications"], { origin });

  // La cuenta ofrece activarlas en este dispositivo.
  await page.goto("/cuenta");
  const section = page.locator("section[aria-labelledby=notificaciones]");
  await expect(section.getByRole("button", { name: "Activar en este dispositivo" })).toBeVisible();

  // El service worker se sirve sin caché.
  const sw = await page.request.get("/sw.js");
  expect(sw.status()).toBe(200);
  expect(sw.headers()["cache-control"]).toContain("no-cache");

  // Se registra y se le entrega un push por las herramientas de Chromium.
  const cdp = await page.context().newCDPSession(page);
  const registered = new Promise<string>((resolve) => {
    cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      const ours = registrations.find((r) => r.scopeURL === `${origin}/` && !r.isDeleted);
      if (ours) resolve(ours.registrationId);
    });
  });
  await cdp.send("ServiceWorker.enable");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
  });
  const registrationId = await registered;
  const shown = () =>
    page.evaluate(async () =>
      (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, url: n.data?.url }) as Shown),
    );

  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin,
    registrationId,
    data: JSON.stringify({ title: "Teo", body: "Hola, ¿vemos listas?", url: "/mensajes/abc", tag: "chat-abc" }),
  });
  await expect.poll(shown).toEqual([{ title: "Teo", body: "Hola, ¿vemos listas?", tag: "chat-abc", url: "/mensajes/abc" }]);

  // Un aviso que intente llevar a otro sitio termina en /inicio.
  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin,
    registrationId,
    data: JSON.stringify({ title: "Raro", body: "x", url: "https://evil.example.com/", tag: "otro" }),
  });
  await expect.poll(shown).toContainEqual({ title: "Raro", body: "x", tag: "otro", url: "/inicio" });

  // Salir de la cuenta sigue funcionando (y antes saca el dispositivo de las notificaciones).
  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Salir de CampusTime" }).click();
  await expect(page).toHaveURL(`${origin}/`);
});
