import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { siteConfig } from "@/config/site";
import {
  CERTIFICATE_DISCLAIMER,
  certificateSentence,
  formatCertificateCode,
  formatCertificateDate,
  formatHoursShort,
} from "@/lib/certificates";
import { findCertificate } from "@/server/certificates";

export const metadata: Metadata = {
  title: "Certificado de horas enseñadas",
  robots: { index: false },
};

export default function CertificatePage({ params }: PageProps<"/certificados/[codigo]">) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <Suspense fallback={<p className="text-muted">Buscando el certificado…</p>}>
        <CertificateView params={params} />
      </Suspense>
    </div>
  );
}

async function CertificateView({ params }: { params: PageProps<"/certificados/[codigo]">["params"] }) {
  // Se busca en cada pedido (el cliente de Supabase no se puede prerenderizar).
  await connection();
  const { codigo } = await params;
  const certificate = await findCertificate(codigo);

  if (!certificate) {
    return (
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">No encontramos ese certificado</h1>
        <p className="mt-3 text-muted">
          Revisá que el código esté bien escrito. Si la persona borró su cuenta, sus certificados dejan de poder verificarse.
        </p>
        <p className="mt-6">
          <Link href="/certificados" className="font-medium text-primary underline-offset-4 hover:underline">
            Probar con otro código
          </Link>
        </p>
      </div>
    );
  }

  const { data } = certificate;
  return (
    <article className="space-y-6">
      <p role="status" className="inline-flex rounded-full bg-primary-soft px-4 py-1.5 text-sm font-semibold">
        ✓ Certificado auténtico de {siteConfig.name}
      </p>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{data.name}</h1>
        {data.institutions.length > 0 ? <p className="mt-1 text-muted">{data.institutions.join(" · ")}</p> : null}
      </div>
      <p className="text-lg">
        {data.name} {certificateSentence(data, siteConfig.name)}
      </p>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Clases y horas por materia</caption>
        <thead className="border-b border-border text-muted">
          <tr>
            <th scope="col" className="py-2 font-medium">
              Materia
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Clases
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Horas
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {data.skills.map((skill) => (
            <tr key={skill.name}>
              <td className="py-2">{skill.name}</td>
              <td className="py-2 text-right tabular-nums">{skill.sessions}</td>
              <td className="py-2 text-right tabular-nums">{formatHoursShort(skill.minutes)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-border font-semibold">
          <tr>
            <th scope="row" className="py-2">
              Total
            </th>
            <td className="py-2 text-right tabular-nums">{data.sessions}</td>
            <td className="py-2 text-right tabular-nums">{formatHoursShort(data.total_minutes)}</td>
          </tr>
        </tfoot>
      </table>
      <div className="space-y-2 rounded-2xl bg-surface p-5 text-sm text-muted">
        <p>
          Emitido el {formatCertificateDate(certificate.issued_at)}, con el código{" "}
          <span className="font-mono text-foreground">{formatCertificateCode(certificate.code)}</span>. Muestra lo que decía el certificado ese día:
          después pudo haber dado más clases.
        </p>
        <p>{CERTIFICATE_DISCLAIMER.replace("{site}", siteConfig.name)}</p>
      </div>
    </article>
  );
}
