import { describe, expect, it } from "vitest";

import { donationEmail, escapeHtml, reportModerationEmail, sessionEmail, type SessionEvent } from "./session-templates";

const data = {
  to: "caro@example.com",
  actorName: "Ana <script>",
  skillName: "Python",
  when: "martes 1 de diciembre, 18:00 a 19:00",
  duration: "1 hora",
  note: "Quiero repasar <b>listas</b>\ny diccionarios",
  meetingUrl: "https://meet.jit.si/CampusTime-abc",
  reason: "No se conectó",
};

describe("sessionEmail", () => {
  it("escapa el texto de las personas en el HTML", () => {
    const email = sessionEmail("requested", data);
    expect(email.subject).toBe("Ana <script> te pidió una clase de Python");
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("Ana &lt;script&gt;");
    expect(email.html).toContain("&lt;b&gt;listas&lt;/b&gt;<br>y diccionarios");
    expect(email.text).toContain('Su mensaje: "Quiero repasar <b>listas</b>');
  });

  it("incluye el link de la videollamada al aceptar", () => {
    const email = sessionEmail("accepted", { ...data, actorName: "Caro" });
    expect(email.subject).toBe("Caro aceptó tu clase de Python");
    expect(email.html).toContain('href="https://meet.jit.si/CampusTime-abc"');
  });

  it("arma un asunto de una sola línea para cada evento", () => {
    const events: SessionEvent[] = ["requested", "accepted", "rejected", "cancelled", "teacher_confirmed", "disputed", "reviewed"];
    for (const event of events) {
      const email = sessionEmail(event, { ...data, actorName: "Ana\nBcc: x" });
      expect(email.subject).not.toMatch(/\n/);
      expect(email.text.length).toBeGreaterThan(20);
    }
  });

  it("escapeHtml cubre comillas", () => {
    expect(escapeHtml(`"'&`)).toBe("&quot;&#39;&amp;");
  });
});

describe("donationEmail", () => {
  it("avisa el regalo y escapa el mensaje", () => {
    const email = donationEmail({ to: "lu@example.com", actorName: "Teo", credits: "1 crédito", memo: "Por <la> ayuda" });
    expect(email.subject).toBe("Teo te regaló 1 crédito");
    expect(email.html).toContain("Por &lt;la&gt; ayuda");
  });
});

describe("reportModerationEmail", () => {
  it("incluye el contenido reportado escapado", () => {
    const email = reportModerationEmail({
      to: "contacto@campustime.com.ar",
      reportId: "r1",
      reporter: "Ana",
      reported: "Beto",
      reportedId: "b1",
      context: "mensaje",
      reason: "Acoso, insultos o amenazas",
      snapshot: "<script>alert(1)</script>",
    });
    expect(email.subject).toBe("[Moderación] Reporte: Acoso, insultos o amenazas");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).not.toContain("<script>");
  });
});
