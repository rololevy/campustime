import { siteConfig } from "@/config/site";
import { formatCredits } from "@/lib/credits";
import type { ReminderItem } from "@/lib/reminders";
import { formatSessionWhen } from "@/lib/scheduling";

import type { Email } from "./send";

export type SessionEvent = "requested" | "accepted" | "rejected" | "cancelled" | "teacher_confirmed" | "disputed" | "reviewed";

export type SessionEmailData = {
  to: string;
  actorName: string;
  skillName: string;
  when: string;
  duration: string;
  note?: string | null;
  meetingUrl?: string | null;
  reason?: string | null;
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] as string);
}

/** Sin saltos de línea ni espacios de más (para asuntos). */
function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

type Block = { text: string; html: string };

const p = (text: string): Block => ({ text, html: `<p>${escapeHtml(text)}</p>` });
const quote = (label: string, value: string): Block => ({
  text: `${label}: "${value}"`,
  html: `<p>${escapeHtml(label)}:</p><blockquote style="margin:0 0 16px;padding-left:12px;border-left:3px solid #ccc">${escapeHtml(value).replace(/\n/g, "<br>")}</blockquote>`,
});
const link = (label: string, url: string): Block => ({
  text: `${label}: ${url}`,
  html: `<p><a href="${escapeHtml(url)}">${escapeHtml(label)}</a></p>`,
});

function build(to: string, subject: string, blocks: Block[]): Email {
  return {
    to,
    subject: oneLine(subject),
    text: blocks.map((b) => b.text).join("\n\n"),
    html: blocks.map((b) => b.html).join("\n"),
  };
}

/** Aviso por email a la otra persona de la sesión. */
export function sessionEmail(event: SessionEvent, data: SessionEmailData): Email {
  const actor = oneLine(data.actorName) || "Alguien";
  const sessions = `${siteConfig.url}/sesiones`;
  const when = p(`📅 ${data.when} (${data.duration}, hora de Argentina).`);

  switch (event) {
    case "requested":
      return build(data.to, `${actor} te pidió una clase de ${data.skillName}`, [
        p(`${actor} quiere que le enseñes ${data.skillName}.`),
        when,
        ...(data.note ? [quote("Su mensaje", data.note)] : []),
        p("Si aceptás, vas a pegar el link de la videollamada (o generar uno de Jitsi). Si no respondés en 48 horas, el pedido vence."),
        link("Responder el pedido", sessions),
      ]);
    case "accepted":
      return build(data.to, `${actor} aceptó tu clase de ${data.skillName}`, [
        p(`¡Listo! ${actor} te va a enseñar ${data.skillName}.`),
        when,
        ...(data.meetingUrl ? [link("Entrar a la videollamada", data.meetingUrl)] : []),
        p("Cuando termine, confirmá en CampusTime que la clase se dio para que se acrediten los créditos."),
        link("Ver tus sesiones", sessions),
      ]);
    case "rejected":
      return build(data.to, `${actor} no puede darte la clase de ${data.skillName}`, [
        p(`${actor} no puede darte la clase de ${data.skillName} del ${data.when}.`),
        p("Los créditos que habías reservado ya volvieron a tu cuenta. Podés buscar a otra persona."),
        link("Buscar quién te enseñe", `${siteConfig.url}/buscar`),
      ]);
    case "cancelled":
      return build(data.to, `${actor} canceló la clase de ${data.skillName}`, [
        p(`${actor} canceló la clase de ${data.skillName}.`),
        when,
        p("Si había créditos reservados, ya volvieron a la cuenta de quien iba a aprender."),
        link("Ver tus sesiones", sessions),
      ]);
    case "teacher_confirmed":
      return build(data.to, `Confirmá tu clase de ${data.skillName} con ${actor}`, [
        p(`${actor} confirmó que te dio la clase de ${data.skillName} del ${data.when}.`),
        p("Si salió bien, confirmalo vos también. Si hubo un problema, avisanos. Si no respondés en 72 horas, la damos por hecha y se acreditan los créditos."),
        link("Confirmar o avisar un problema", sessions),
      ]);
    case "reviewed":
      return build(data.to, `${actor} calificó la clase de ${data.skillName}`, [
        p(`${actor} ya calificó la clase de ${data.skillName} del ${data.when}.`),
        p("Las reseñas son a ciegas: vas a ver la suya cuando califiques vos, o cuando pasen 7 días desde la clase."),
        link("Calificar la clase", sessions),
      ]);
    case "disputed":
      return build(data.to, `${actor} avisó un problema con la clase de ${data.skillName}`, [
        p(`${actor} avisó que hubo un problema con la clase de ${data.skillName} del ${data.when}.`),
        ...(data.reason ? [quote("Lo que contó", data.reason)] : []),
        p("Moderación lo va a revisar y les va a escribir. Mientras tanto, los créditos quedan reservados."),
        link("Ver tus sesiones", sessions),
      ]);
  }
}

/** Aviso a moderación cuando se abre una disputa. */
export function disputeModerationEmail(data: {
  to: string;
  sessionId: string;
  teacher: string;
  learner: string;
  openedBy: string;
  skillName: string;
  when: string;
  reason: string;
}): Email {
  return build(data.to, `[Moderación] Disputa en una clase de ${data.skillName}`, [
    p(`Sesión: ${data.sessionId}`),
    p(`Enseña: ${data.teacher} · Aprende: ${data.learner} · Abrió la disputa: ${data.openedBy}`),
    p(`Cuándo: ${data.when}`),
    quote("Motivo", data.reason),
    p("Resolver con admin_resolve_dispute(session_id, pagar) desde el servidor."),
  ]);
}

/** Aviso a quien recibe un regalo de créditos. */
export function donationEmail(data: { to: string; actorName: string; credits: string; memo?: string | null }): Email {
  const actor = oneLine(data.actorName) || "Alguien";
  return build(data.to, `${actor} te regaló ${data.credits}`, [
    p(`${actor} te regaló ${data.credits} en ${siteConfig.name}.`),
    ...(data.memo ? [quote("Su mensaje", data.memo)] : []),
    p("Ya están en tu cuenta: usalos para aprender lo que quieras."),
    link("Buscar quién te enseñe", `${siteConfig.url}/buscar`),
  ]);
}

/** Aviso a moderación de un reporte nuevo. */
export function reportModerationEmail(data: {
  to: string;
  reportId: string;
  reporter: string;
  reported: string;
  reportedId: string;
  context: string;
  reason: string;
  details?: string | null;
  snapshot?: string | null;
}): Email {
  return build(data.to, `[Moderación] Reporte: ${data.reason}`, [
    p(`Reporte: ${data.reportId}`),
    p(`Reportó: ${data.reporter} · Reportada: ${data.reported} (${data.reportedId}) · Desde: ${data.context}`),
    p(`Motivo: ${data.reason}`),
    ...(data.details ? [quote("Lo que contó", data.details)] : []),
    ...(data.snapshot ? [quote("Contenido reportado", data.snapshot)] : []),
    p("Revisalo en la tabla public.reports (Supabase Studio) hasta que esté el panel de moderación."),
  ]);
}

/** Aviso a una persona suspendida. */
export function suspensionEmail(to: string): Email {
  return build(to, `Tu cuenta de ${siteConfig.name} está suspendida`, [
    p(`El equipo de moderación suspendió tu cuenta de ${siteConfig.name} después de revisar un reporte.`),
    p("Mientras dure la suspensión no vas a poder buscar, pedir ni dar clases, ni escribir mensajes. Las clases futuras que tenías pendientes se cancelaron y los créditos reservados volvieron a cada cuenta."),
    p(`Si creés que es un error, respondé este mail o escribinos a ${siteConfig.contactEmail}.`),
  ]);
}

/** Aviso a las dos personas cuando moderación resuelve una disputa. */
export function disputeSettledEmail(data: { to: string; skillName: string; when: string; paid: boolean; credits: string }): Email {
  return build(data.to, `Moderación resolvió la disputa de la clase de ${data.skillName}`, [
    p(`Revisamos lo que pasó con la clase de ${data.skillName} del ${data.when}.`),
    p(
      data.paid
        ? `Decidimos darla por hecha: ${data.credits} pasaron a quien enseñó.`
        : `Decidimos no darla por hecha: ${data.credits} volvieron a quien iba a aprender.`,
    ),
    p(`Si tenés dudas, respondé este mail o escribinos a ${siteConfig.contactEmail}.`),
    link("Ver tus sesiones", `${siteConfig.url}/sesiones`),
  ]);
}

/** Aviso a quien pidió sumar su universidad cuando se aprueba el dominio. */
export function domainApprovedEmail(data: { to: string; domain: string }): Email {
  return build(data.to, `Sumamos tu universidad a ${siteConfig.name}`, [
    p(`Ya aceptamos los emails de ${data.domain}. Si verificaste tu email institucional, tu acreditación ya está activa y recibiste los créditos de bienvenida.`),
    link("Entrar a CampusTime", `${siteConfig.url}/inicio`),
  ]);
}

/** Recordatorio de las clases del día siguiente: un solo mail con todas las de la persona. */
export function classRemindersEmail(data: { to: string; items: ReminderItem[] }): Email {
  const [first] = data.items;
  const subject =
    data.items.length === 1
      ? `Mañana: tu clase de ${first.skillName} con ${oneLine(first.otherName)}`
      : `Mañana tenés ${data.items.length} clases en ${siteConfig.name}`;
  const blocks: Block[] = [
    p(data.items.length === 1 ? "Te recordamos tu clase de mañana (hora de Argentina):" : "Te recordamos tus clases de mañana (hora de Argentina):"),
  ];
  for (const item of data.items) {
    const other = oneLine(item.otherName) || "Alguien";
    const what = item.role === "teach" ? `Le enseñás ${item.skillName} a ${other}` : `${other} te enseña ${item.skillName}`;
    blocks.push(p(`📅 ${what}: ${formatSessionWhen(item.startsAt, item.durationMinutes)}.`));
    blocks.push(item.meetingUrl ? link("Entrar a la videollamada", item.meetingUrl) : p("Todavía no hay link de videollamada: coordínenlo por el chat."));
  }
  blocks.push(
    p("Si al final no vas a poder, avisá por el chat y cancelala desde Sesiones: así se libera el horario y los créditos reservados vuelven."),
    link("Ver tus sesiones", `${siteConfig.url}/sesiones`),
  );
  return build(data.to, subject, blocks);
}

/** Resultado de la revisión de una constancia. El mensaje del equipo se muestra escapado. */
export function documentReviewedEmail(data: { to: string; approved: boolean; institution: string; note?: string | null }): Email {
  const inicio = link(`Entrar a ${siteConfig.name}`, `${siteConfig.url}/inicio`);
  if (data.approved) {
    return build(data.to, `Aprobamos tu constancia: ya estás en ${siteConfig.name}`, [
      p(`Revisamos tu constancia y tu acreditación en ${data.institution} ya está activa. Recibiste los créditos de bienvenida para tus primeras clases.`),
      ...(data.note ? [quote("El equipo te dejó este mensaje", data.note)] : []),
      p("Ya borramos el archivo que subiste."),
      inicio,
    ]);
  }
  return build(data.to, "No pudimos aprobar tu constancia", [
    p(`Revisamos la constancia que mandaste para ${data.institution} y no la pudimos aprobar.`),
    ...(data.note ? [quote("El motivo", data.note)] : []),
    p("Podés mandar otra desde tu inicio. Ya borramos el archivo que subiste."),
    inicio,
  ]);
}

/** Confirmación de que se borró la cuenta. */
export function accountDeletedEmail(to: string): Email {
  return build(to, `Borramos tu cuenta de ${siteConfig.name}`, [
    p(`Tal como pediste, borramos tu cuenta de ${siteConfig.name} y tus datos personales.`),
    p("Si tenías clases pendientes, se cancelaron y los créditos reservados volvieron a cada persona. Tu saldo pasó al fondo solidario de la comunidad."),
    p(`Si no fuiste vos, escribinos enseguida a ${siteConfig.contactEmail}. Gracias por haber sido parte.`),
  ]);
}

/** Invitación a quien se anotó en la lista de espera. Lo que contó se muestra escapado. */
export function waitlistInvitationEmail(data: { to: string; wantsToTeach?: string | null; wantsToLearn?: string | null }): Email {
  const blocks: Block[] = [
    p(`Te anotaste en la lista de espera de ${siteConfig.name} y ya podés entrar.`),
    p(
      "Entrá con este mismo email (te mandamos un código, sin contraseñas) o con Google. Después verificás tu email institucional y recibís créditos de bienvenida para tus primeras clases.",
    ),
  ];
  if (data.wantsToTeach) {
    blocks.push(quote("Nos contaste que podés enseñar", data.wantsToTeach), p("Cargalo en tu inicio para que te encuentren."));
  }
  if (data.wantsToLearn) {
    blocks.push(quote("Y que querés aprender", data.wantsToLearn), p("Buscá quién lo enseña y pedí tu primera clase."));
  }
  blocks.push(
    link(`Entrar a ${siteConfig.name}`, `${siteConfig.url}/ingresar`),
    p("Te escribimos esta única vez porque te anotaste en la lista de espera. Si ya no te interesa, ignorá este mail."),
  );
  return build(data.to, `Ya podés entrar a ${siteConfig.name}`, blocks);
}

/** Respuesta del equipo a un comentario. Los dos textos van escapados. */
export function feedbackReplyEmail(data: { to: string; body: string; reply: string }): Email {
  return build(data.to, `Te respondimos en ${siteConfig.name}`, [
    quote("Sobre lo que nos contaste", data.body.length > 300 ? `${data.body.slice(0, 300)}…` : data.body),
    quote("Te respondemos", data.reply),
    link("Verlo en CampusTime", `${siteConfig.url}/comentarios`),
    p("Gracias por ayudarnos a mejorar."),
  ]);
}

/** Aviso de un ajuste de créditos hecho por el equipo, con el motivo. */
export function creditsAdjustedEmail(data: { to: string; minutes: number; reason: string; balance: string }): Email {
  const amount = formatCredits(data.minutes);
  return build(data.to, data.minutes > 0 ? `Sumamos ${amount} a tu cuenta de ${siteConfig.name}` : `Descontamos ${amount} de tu cuenta de ${siteConfig.name}`, [
    p(data.minutes > 0 ? `El equipo de ${siteConfig.name} sumó ${amount} a tu cuenta.` : `El equipo de ${siteConfig.name} descontó ${amount} de tu cuenta.`),
    quote("Motivo", data.reason),
    p(`Tu saldo ahora es de ${data.balance}.`),
    link("Ver tus movimientos", `${siteConfig.url}/historial?ver=movimientos`),
    p(`Si creés que es un error, respondé este mail o escribinos a ${siteConfig.contactEmail}.`),
  ]);
}
