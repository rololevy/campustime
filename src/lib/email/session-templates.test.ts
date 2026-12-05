import { describe, expect, it } from "vitest";

import {
  accountDeletedEmail,
  classRemindersEmail,
  creditsAdjustedEmail,
  disputeSettledEmail,
  documentReviewedEmail,
  domainApprovedEmail,
  donationEmail,
  escapeHtml,
  feedbackReplyEmail,
  reportModerationEmail,
  sessionEmail,
  suspensionEmail,
  waitlistInvitationEmail,
  type SessionEvent,
} from "./session-templates";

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

describe("emails de moderación", () => {
  it("arman asuntos y textos claros", () => {
    expect(suspensionEmail("x@example.com").subject).toBe("Tu cuenta de CampusTime está suspendida");
    const paid = disputeSettledEmail({ to: "x@example.com", skillName: "Python", when: "martes 1 de diciembre, 18:00 a 19:00", paid: true, credits: "1 crédito" });
    expect(paid.text).toContain("1 crédito pasaron a quien enseñó");
    const refunded = disputeSettledEmail({ to: "x@example.com", skillName: "Python", when: "martes", paid: false, credits: "1 crédito" });
    expect(refunded.text).toContain("volvieron a quien iba a aprender");
    expect(domainApprovedEmail({ to: "x@example.com", domain: "nueva.edu.ar" }).text).toContain("nueva.edu.ar");
  });
});

describe("accountDeletedEmail", () => {
  it("confirma el borrado", () => {
    const email = accountDeletedEmail("x@example.com");
    expect(email.subject).toBe("Borramos tu cuenta de CampusTime");
    expect(email.text).toContain("fondo solidario");
  });
});

describe("waitlistInvitationEmail", () => {
  it("lleva al ingreso y muestra lo que la persona contó, escapado", () => {
    const email = waitlistInvitationEmail({ to: "lu@example.com", wantsToTeach: "Guitarra <b>criolla</b>", wantsToLearn: null });
    expect(email.subject).toBe("Ya podés entrar a CampusTime");
    expect(email.text).toContain("/ingresar");
    expect(email.text).toContain('Nos contaste que podés enseñar: "Guitarra <b>criolla</b>"');
    expect(email.html).toContain("Guitarra &lt;b&gt;criolla&lt;/b&gt;");
    expect(email.text).not.toContain("querés aprender");
  });
});

describe("feedbackReplyEmail", () => {
  it("cita el comentario y la respuesta, escapados", () => {
    const email = feedbackReplyEmail({ to: "lu@example.com", body: "No <i>carga</i>", reply: "Ya lo arreglamos" });
    expect(email.subject).toBe("Te respondimos en CampusTime");
    expect(email.html).toContain("No &lt;i&gt;carga&lt;/i&gt;");
    expect(email.text).toContain('Te respondemos: "Ya lo arreglamos"');
    expect(email.text).toContain("/comentarios");
  });
});

describe("creditsAdjustedEmail", () => {
  it("dice cuánto, por qué y el saldo nuevo", () => {
    const added = creditsAdjustedEmail({ to: "lu@example.com", minutes: 90, reason: "Clase que no se <b>registró</b>", balance: "3,5 créditos" });
    expect(added.subject).toBe("Sumamos 1,5 créditos a tu cuenta de CampusTime");
    expect(added.text).toContain('Motivo: "Clase que no se <b>registró</b>"');
    expect(added.html).not.toContain("<b>registró");
    expect(added.text).toContain("3,5 créditos");
    const removed = creditsAdjustedEmail({ to: "lu@example.com", minutes: -60, reason: "Bono duplicado", balance: "1 crédito" });
    expect(removed.subject).toBe("Descontamos 1 crédito de tu cuenta de CampusTime");
  });
});

describe("documentReviewedEmail", () => {
  it("al aprobar dice dónde quedó acreditada y que el archivo se borró", () => {
    const email = documentReviewedEmail({ to: "lu@example.com", approved: true, institution: "UNRC" });
    expect(email.subject).toBe("Aprobamos tu constancia: ya estás en CampusTime");
    expect(email.text).toContain("tu acreditación en UNRC ya está activa");
    expect(email.text).toContain("Ya borramos el archivo");
    expect(email.text).toContain("/inicio");
  });

  it("al rechazar cita el motivo, escapado, e invita a mandar otra", () => {
    const email = documentReviewedEmail({ to: "lu@example.com", approved: false, institution: "UBA", note: "No se ve tu <b>nombre</b>" });
    expect(email.subject).toBe("No pudimos aprobar tu constancia");
    expect(email.text).toContain('El motivo: "No se ve tu <b>nombre</b>"');
    expect(email.html).not.toContain("<b>nombre");
    expect(email.text).toContain("Podés mandar otra");
  });
});

describe("classRemindersEmail", () => {
  const item = {
    role: "learn" as const,
    skillName: "Python",
    otherName: "Teo <b>Enseña</b>",
    startsAt: "2026-12-06T21:00:00Z",
    durationMinutes: 60,
    meetingUrl: "https://meet.jit.si/campustime-abc",
  };

  it("una clase: quién, qué, cuándo (hora de Argentina) y el link", () => {
    const email = classRemindersEmail({ to: "lu@example.com", items: [item] });
    expect(email.subject).toBe("Mañana: tu clase de Python con Teo <b>Enseña</b>");
    expect(email.text).toContain("Teo <b>Enseña</b> te enseña Python: domingo 6 de diciembre, 18:00 a 19:00.");
    expect(email.html).not.toContain("<b>Enseña");
    expect(email.text).toContain("Entrar a la videollamada: https://meet.jit.si/campustime-abc");
    expect(email.text).toContain("/sesiones");
  });

  it("varias clases en un solo mail, y sin link avisa que lo coordinen", () => {
    const email = classRemindersEmail({
      to: "lu@example.com",
      items: [item, { ...item, role: "teach", skillName: "SQL", otherName: "Ana", startsAt: "2026-12-06T23:00:00Z", meetingUrl: null }],
    });
    expect(email.subject).toBe("Mañana tenés 2 clases en CampusTime");
    expect(email.text).toContain("Le enseñás SQL a Ana: domingo 6 de diciembre, 20:00 a 21:00.");
    expect(email.text).toContain("Todavía no hay link de videollamada");
  });
});
