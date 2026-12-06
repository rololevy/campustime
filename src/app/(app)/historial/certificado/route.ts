import { siteConfig } from "@/config/site";
import { buildCertificatePdf, pdfSafe } from "@/lib/certificates";
import { issueMyCertificate } from "@/server/certificates";

/**
 * Descarga el certificado de horas enseñadas (PDF). La base lo emite con la
 * sesión de la persona; si nada cambió desde el último, devuelve el mismo.
 */
export async function GET() {
  const result = await issueMyCertificate();
  if (!result.ok) {
    return new Response(result.message, { status: result.status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  const certificate = { ...result.certificate, data: { ...result.certificate.data, name: pdfSafe(result.certificate.data.name) || "Persona sin nombre" } };
  const pdf = await buildCertificatePdf(certificate, siteConfig);
  return new Response(new Blob([pdf as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), {
    headers: {
      "content-disposition": `attachment; filename="certificado-horas-${siteConfig.name.toLowerCase()}.pdf"`,
      "cache-control": "no-store",
    },
  });
}
