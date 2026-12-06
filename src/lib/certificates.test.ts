import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import {
  buildCertificatePdf,
  certificateSentence,
  formatCertificateCode,
  formatHoursLong,
  formatHoursShort,
  pdfSafe,
  type Certificate,
  type CertificateData,
} from "./certificates";

const data: CertificateData = {
  name: "Teo Enseña",
  institutions: ["Universidad Tecnológica Nacional – Facultad Regional General Pacheco"],
  total_minutes: 180,
  sessions: 3,
  learners: 2,
  first_at: "2026-11-02T21:00:00Z",
  last_at: "2026-12-01T21:00:00Z",
  skills: [
    { name: "Análisis Matemático I", sessions: 2, minutes: 150 },
    { name: "Excel", sessions: 1, minutes: 30 },
  ],
};
const site = { name: "CampusTime", url: "https://campustime.com.ar", tagline: "Banco de tiempo universitario" };

describe("textos del certificado", () => {
  it("el código se agrupa de a cinco", () => {
    expect(formatCertificateCode("ABCDEFGHJKLMNPQRSTUV")).toBe("ABCDE-FGHJK-LMNPQ-RSTUV");
  });

  it("las horas, largas y cortas", () => {
    expect(formatHoursLong(30)).toBe("30 minutos");
    expect(formatHoursLong(60)).toBe("1 hora");
    expect(formatHoursLong(150)).toBe("2 horas y 30 minutos");
    expect(formatHoursShort(150)).toBe("2,5");
    expect(formatHoursShort(60)).toBe("1");
  });

  it("la oración, con período o con un solo día", () => {
    expect(certificateSentence(data, "CampusTime")).toBe(
      "enseñó 3 horas en 3 clases a 2 personas de la comunidad universitaria a través de CampusTime, entre el 2 de noviembre de 2026 y el 1 de diciembre de 2026.",
    );
    expect(certificateSentence({ ...data, sessions: 1, learners: 1, total_minutes: 60, last_at: data.first_at }, "CampusTime")).toBe(
      "enseñó 1 hora en 1 clase a 1 persona de la comunidad universitaria a través de CampusTime, el 2 de noviembre de 2026.",
    );
  });

  it("pdfSafe deja el castellano y saca lo que la fuente del PDF no puede mostrar", () => {
    expect(pdfSafe("Ñandú Pérez – “Profe” 🎸 李")).toBe("Ñandú Pérez – “Profe”");
    expect(pdfSafe("  muchos   espacios\n")).toBe("muchos espacios");
  });
});

describe("buildCertificatePdf", () => {
  const certificate: Certificate = { code: "ABCDEFGHJKLMNPQRSTUV", issued_at: "2026-12-06T15:00:00Z", data };

  it("arma un PDF de una página con título y metadatos", async () => {
    const bytes = await buildCertificatePdf(certificate, site);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe("Certificado de horas enseñadas – Teo Enseña");
    expect(pdf.getAuthor()).toBe("CampusTime");
  });

  it("aguanta muchas materias, nombres largos y caracteres raros sin romperse", async () => {
    const skills = Array.from({ length: 20 }, (_, i) => ({ name: `Materia con un nombre larguísimo número ${i} ✨`, sessions: 1, minutes: 60 }));
    const bytes = await buildCertificatePdf(
      { ...certificate, data: { ...data, name: "Lu 🎓 Ñoño", skills, institutions: ["UBA", "UNLP – Facultad de Informática"] } },
      site,
    );
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
});
