import type { Metadata } from "next";
import Link from "next/link";

import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Para universidades",
  description: `Cómo funciona ${siteConfig.name} para una universidad: quién puede entrar, qué datos se manejan y cómo participar.`,
};

const link = "font-medium text-primary underline-offset-4 hover:underline";

export default function UniversitiesPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Para universidades</h1>
      <p className="mt-4 text-lg text-muted">
        {siteConfig.name} es un banco de tiempo entre personas de la comunidad universitaria argentina: quien enseña una hora gana un crédito para
        aprender de otra persona. No hay dinero de por medio. Esta página es para equipos de universidades, facultades, cátedras o centros de
        estudiantes que quieran saber cómo funciona.
      </p>

      <section className="mt-10 space-y-3">
        <h2 className="text-xl font-semibold">Quién puede entrar</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>Estudiantes, docentes y nodocentes de cualquier universidad o instituto universitario del país, mayores de 18 años.</li>
          <li>
            Para dar o pedir clases, cada persona verifica su email institucional. Ya están registrados los dominios de las universidades e
            institutos del listado oficial de la Subsecretaría de Políticas Universitarias.
          </li>
          <li>
            Si un dominio falta (por ejemplo, el de una facultad), la persona lo pide desde la app y lo sumamos. Quien no tiene email institucional
            puede acreditarse con una constancia, que revisa una persona del equipo y se borra apenas se decide.
          </li>
        </ul>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="text-xl font-semibold">Cómo son las clases</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>Son virtuales, por videollamada: nadie tiene que encontrarse en persona con alguien que no conoce.</li>
          <li>Se confirman entre las dos personas, con reseñas, reportes, bloqueo y moderación.</li>
          <li>
            Las reglas incluyen integridad académica: se enseña, no se hacen trabajos prácticos ni exámenes por otras personas (
            <Link href="/terminos" className={link}>
              términos
            </Link>
            ).
          </li>
          <li>
            Quien enseña puede descargar un certificado de horas enseñadas, con un código que cualquiera verifica en{" "}
            <Link href="/certificados" className={link}>
              /certificados
            </Link>
            . No es un título ni lo emite una universidad, pero sirve para mostrar el trabajo hecho.
          </li>
        </ul>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="text-xl font-semibold">Datos personales</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>No compartimos con ninguna universidad datos de sus estudiantes ni de su personal.</li>
          <li>Los emails nunca se muestran a otras personas. Cada persona puede descargar o borrar sus datos cuando quiera.</li>
          <li>
            El detalle está en la{" "}
            <Link href="/privacidad" className={link}>
              política de privacidad
            </Link>
            .
          </li>
        </ul>
      </section>

      <section className="mt-10 space-y-3">
        <h2 className="text-xl font-semibold">Si quieren participar</h2>
        <p>No hace falta ningún convenio para que su comunidad lo use. Si quieren sumarse de forma más activa, podemos:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>registrar los dominios de email de sus facultades o sedes;</li>
          <li>sumar las materias de sus carreras al catálogo;</li>
          <li>contarles cómo difundirlo entre estudiantes y docentes.</li>
        </ul>
        <p>
          Hoy la moderación la hace el equipo de {siteConfig.name} para todas las universidades. Si con el tiempo hace falta, la idea es que cada
          universidad pueda tener sus propias personas moderadoras.
        </p>
        <p>
          El código es abierto (AGPL-3.0): una universidad también puede revisarlo o instalarlo en sus propios servidores.
        </p>
        <p>
          Escribinos a{" "}
          <a href={`mailto:${siteConfig.contactEmail}`} className={link}>
            {siteConfig.contactEmail}
          </a>
          .
        </p>
      </section>
    </div>
  );
}
