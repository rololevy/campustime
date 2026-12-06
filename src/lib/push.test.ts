import { describe, expect, it } from "vitest";

import { deliver, messagePush, pushSubscriptionSchema, sessionPush } from "./push";

const keys = { p256dh: "B" + "A".repeat(86), auth: "c".repeat(22) };

describe("pushSubscriptionSchema", () => {
  it("acepta los servicios de push de los navegadores", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/QGt7abc",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ]) {
      expect(pushSubscriptionSchema.safeParse({ endpoint, keys }).success, endpoint).toBe(true);
    }
  });

  it("rechaza cualquier otra dirección (el servidor no manda pedidos a donde le digan)", () => {
    for (const endpoint of ["https://evil.example.com/x", "http://fcm.googleapis.com/fcm/send/x", "https://fcm.googleapis.com.evil.com/x", "https://localhost/x"]) {
      expect(pushSubscriptionSchema.safeParse({ endpoint, keys }).success, endpoint).toBe(false);
    }
    expect(pushSubscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { ...keys, auth: "x" } }).success).toBe(false);
  });
});

describe("avisos", () => {
  it("mensaje: quién, el comienzo del texto y el link al chat; se agrupan por conversación", () => {
    const push = messagePush("Lu", `Hola Teo, ${"bla ".repeat(60)}`, "c1");
    expect(push.title).toBe("Lu");
    expect(push.body.length).toBeLessThanOrEqual(140);
    expect(push.body.endsWith("…")).toBe(true);
    expect(push).toMatchObject({ url: "/mensajes/c1", tag: "chat-c1" });
  });

  it("clases: un título por evento y el cuándo", () => {
    expect(sessionPush("requested", "Lu", "Python", "martes 1 de diciembre, 18:00 a 19:00", "s1")).toEqual({
      title: "Lu te pidió una clase de Python",
      body: "martes 1 de diciembre, 18:00 a 19:00. Respondé desde Sesiones.",
      url: "/sesiones",
      tag: "session-s1",
    });
    expect(sessionPush("cancelled", "Teo", "Excel", "lunes 7", "s2").title).toBe("Teo canceló la clase de Excel");
    expect(sessionPush("reviewed", "", "Excel", "lunes 7", "s2").title).toBe("Alguien te dejó una reseña");
  });
});

describe("deliver", () => {
  it("separa lo entregado, lo que ya no existe (404 y 410) y lo que falló", async () => {
    const targets = ["ok", "gone", "notfound", "error"].map((name) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, p256dh: "k", auth: "a" }));
    const send = async (target: (typeof targets)[number]) => {
      if (target.endpoint.endsWith("gone")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
      if (target.endpoint.endsWith("notfound")) throw Object.assign(new Error("Not found"), { statusCode: 404 });
      if (target.endpoint.endsWith("error")) throw Object.assign(new Error("Server error"), { statusCode: 500 });
      return {};
    };
    expect(await deliver(targets, send)).toEqual({
      delivered: ["https://fcm.googleapis.com/fcm/send/ok"],
      gone: ["https://fcm.googleapis.com/fcm/send/gone", "https://fcm.googleapis.com/fcm/send/notfound"],
      failed: ["https://fcm.googleapis.com/fcm/send/error"],
    });
  });
});
