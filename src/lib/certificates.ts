import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

import { TIME_ZONE } from "./scheduling";

/** Certificado de horas enseñadas: datos, textos y el PDF. */

export type CertificateData = {
  name: string;
  institutions: string[];
  total_minutes: number;
  sessions: number;
  learners: number;
  first_at: string;
  last_at: string;
  skills: { name: string; sessions: number; minutes: number }[];
};

export type Certificate = { code: string; issued_at: string; data: CertificateData };

/** "ABCDE…" (20) → "ABCDE-FGHIJ-KLMNO-PQRST", más fácil de leer y de copiar. */
export function formatCertificateCode(code: string): string {
  return code.match(/.{1,5}/g)?.join("-") ?? code;
}

/** 90 → "1 hora y 30 minutos"; 120 → "2 horas"; 30 → "30 minutos". */
export function formatHoursLong(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const h = hours === 1 ? "1 hora" : `${hours} horas`;
  const m = rest === 1 ? "1 minuto" : `${rest} minutos`;
  if (hours === 0) return m;
  return rest === 0 ? h : `${h} y ${m}`;
}

/** 150 → "2,5"; 60 → "1"; 20 → "0,3" (horas con un decimal, para la tabla). */
export function formatHoursShort(minutes: number): string {
  return (Math.round((minutes / 60) * 10) / 10).toLocaleString("es-AR", { maximumFractionDigits: 1 });
}

const longDate = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: TIME_ZONE });

export function formatCertificateDate(value: string | Date): string {
  return longDate.format(new Date(value));
}

/** "enseñó 3 horas en 4 clases a 2 personas …, entre el … y el …". */
export function certificateSentence(data: CertificateData, siteName: string): string {
  const classes = data.sessions === 1 ? "1 clase" : `${data.sessions} clases`;
  const people = data.learners === 1 ? "1 persona" : `${data.learners} personas`;
  const first = formatCertificateDate(data.first_at);
  const last = formatCertificateDate(data.last_at);
  const when = first === last ? `el ${first}` : `entre el ${first} y el ${last}`;
  return `enseñó ${formatHoursLong(data.total_minutes)} en ${classes} a ${people} de la comunidad universitaria a través de ${siteName}, ${when}.`;
}

export const CERTIFICATE_DISCLAIMER =
  "Las horas corresponden a clases virtuales que las dos personas confirmaron que se dieron (o que nadie objetó dentro de las 72 horas). " +
  "{site} es un banco de tiempo entre personas de la comunidad universitaria: no es una institución educativa, y este certificado no es un título ni lo emite una universidad.";

// Las fuentes estándar del PDF (Helvetica) solo tienen los caracteres de
// Windows-1252: alcanza para el castellano, pero un emoji o un ideograma en el
// nombre haría fallar el PDF. Esos caracteres se sacan.
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

export function pdfSafe(text: string): string {
  return [...text.normalize("NFC")]
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0;
      return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || CP1252_EXTRA.has(char);
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

const COLORS = { text: rgb(0.059, 0.09, 0.165), muted: rgb(0.278, 0.333, 0.412), primary: rgb(0.263, 0.22, 0.792), line: rgb(0.875, 0.894, 0.933) };
const A4: [number, number] = [595.28, 841.89];
const MARGIN = 64;

type Fonts = { regular: PDFFont; bold: PDFFont };

/** Escribe un párrafo con cortes de línea; devuelve la nueva altura. */
function paragraph(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color = COLORS.text, width = A4[0] - 2 * MARGIN): number {
  const words = pdfSafe(text).split(" ");
  let line = "";
  const lineHeight = size * 1.45;
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) > width && line) {
      page.drawText(line, { x: MARGIN, y, size, font, color });
      y -= lineHeight;
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) {
    page.drawText(line, { x: MARGIN, y, size, font, color });
    y -= lineHeight;
  }
  return y;
}

function skillRows(skills: CertificateData["skills"]): CertificateData["skills"] {
  if (skills.length <= 12) return skills;
  const rest = skills.slice(11);
  return [
    ...skills.slice(0, 11),
    { name: `Otras ${rest.length} materias`, sessions: rest.reduce((t, s) => t + s.sessions, 0), minutes: rest.reduce((t, s) => t + s.minutes, 0) },
  ];
}

/** Arma el PDF (A4) del certificado. */
export async function buildCertificatePdf(certificate: Certificate, site: { name: string; url: string; tagline: string }): Promise<Uint8Array> {
  const { data } = certificate;
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfSafe(`Certificado de horas enseñadas – ${data.name}`));
  pdf.setAuthor(site.name);
  pdf.setCreator(site.name);
  pdf.setLanguage("es-AR");
  pdf.setCreationDate(new Date(certificate.issued_at));
  const page = pdf.addPage(A4);
  const fonts: Fonts = { regular: await pdf.embedFont(StandardFonts.Helvetica), bold: await pdf.embedFont(StandardFonts.HelveticaBold) };
  const right = A4[0] - MARGIN;

  let y = A4[1] - MARGIN;
  page.drawText(pdfSafe(`${site.name.toUpperCase()} · ${site.tagline.toUpperCase()}`), { x: MARGIN, y, size: 9, font: fonts.bold, color: COLORS.primary });
  y -= 40;
  page.drawText("Certificado de horas enseñadas", { x: MARGIN, y, size: 24, font: fonts.bold, color: COLORS.text });
  y -= 20;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: right, y }, thickness: 1, color: COLORS.line });
  y -= 36;

  y = paragraph(page, "Certificamos que", y, fonts.regular, 12, COLORS.muted);
  y -= 6;
  y = paragraph(page, data.name, y, fonts.bold, 20);
  for (const institution of data.institutions) y = paragraph(page, institution, y, fonts.regular, 11, COLORS.muted);
  y -= 10;
  y = paragraph(page, certificateSentence(data, site.name), y, fonts.regular, 13);
  y -= 18;

  // Tabla por materia.
  const columns = { skill: MARGIN, sessions: right - 150, hours: right - 60 };
  page.drawText("Materia", { x: columns.skill, y, size: 10, font: fonts.bold, color: COLORS.muted });
  page.drawText("Clases", { x: columns.sessions, y, size: 10, font: fonts.bold, color: COLORS.muted });
  page.drawText("Horas", { x: columns.hours, y, size: 10, font: fonts.bold, color: COLORS.muted });
  y -= 8;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: right, y }, thickness: 0.5, color: COLORS.line });
  y -= 16;
  for (const skill of skillRows(data.skills)) {
    let name = pdfSafe(skill.name);
    while (fonts.regular.widthOfTextAtSize(name, 11) > columns.sessions - MARGIN - 12 && name.length > 4) name = `${name.slice(0, -2)}…`;
    page.drawText(name, { x: columns.skill, y, size: 11, font: fonts.regular, color: COLORS.text });
    page.drawText(String(skill.sessions), { x: columns.sessions, y, size: 11, font: fonts.regular, color: COLORS.text });
    page.drawText(formatHoursShort(skill.minutes), { x: columns.hours, y, size: 11, font: fonts.regular, color: COLORS.text });
    y -= 18;
  }
  page.drawLine({ start: { x: MARGIN, y: y + 6 }, end: { x: right, y: y + 6 }, thickness: 0.5, color: COLORS.line });
  page.drawText("Total", { x: columns.skill, y: y - 10, size: 11, font: fonts.bold, color: COLORS.text });
  page.drawText(String(data.sessions), { x: columns.sessions, y: y - 10, size: 11, font: fonts.bold, color: COLORS.text });
  page.drawText(formatHoursShort(data.total_minutes), { x: columns.hours, y: y - 10, size: 11, font: fonts.bold, color: COLORS.text });
  y -= 44;

  y = paragraph(page, CERTIFICATE_DISCLAIMER.replace("{site}", site.name), y, fonts.regular, 9.5, COLORS.muted);

  // Verificación, abajo de todo.
  const code = formatCertificateCode(certificate.code);
  let bottom = MARGIN + 52;
  page.drawLine({ start: { x: MARGIN, y: bottom + 22 }, end: { x: right, y: bottom + 22 }, thickness: 1, color: COLORS.line });
  page.drawText(`Emitido el ${formatCertificateDate(certificate.issued_at)}.`, { x: MARGIN, y: bottom, size: 10, font: fonts.regular, color: COLORS.text });
  bottom -= 16;
  page.drawText(`Código de verificación: ${code}`, { x: MARGIN, y: bottom, size: 10, font: fonts.bold, color: COLORS.text });
  bottom -= 16;
  page.drawText(pdfSafe(`Verificalo en ${site.url.replace(/^https?:\/\//, "")}/certificados/${certificate.code}`), {
    x: MARGIN,
    y: bottom,
    size: 10,
    font: fonts.regular,
    color: COLORS.primary,
  });
  return pdf.save();
}
