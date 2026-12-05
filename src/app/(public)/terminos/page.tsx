import type { Metadata } from "next";
import Link from "next/link";

import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Términos y condiciones",
  description: `Las reglas para usar ${siteConfig.name}: créditos, clases, integridad académica, conducta y moderación.`,
};

const linkClass = "font-medium text-primary underline underline-offset-2";

export default function TermsPage() {
  const contact = siteConfig.contactEmail;
  return (
    <article className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <header className="border-b border-border pb-8">
        <p className="text-sm font-semibold tracking-wide text-primary uppercase">Versión {siteConfig.legalVersion}</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">Términos y condiciones</h1>
        <p className="mt-4 text-lg text-muted">
          Estas son las reglas para usar {siteConfig.name}. Al aceptarlas, te comprometés a cumplirlas. Si algo no queda claro, escribinos a{" "}
          <a href={`mailto:${contact}`} className={linkClass}>
            {contact}
          </a>
          .
        </p>
      </header>

      <div className="mt-10 space-y-10 leading-relaxed [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-2 [&_p]:mt-3 [&_p]:text-muted [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-muted">
        <section>
          <h2>1. Qué es {siteConfig.name}</h2>
          <p>
            {siteConfig.name} es un banco de tiempo para la comunidad universitaria argentina: enseñás lo que sabés, ganás créditos y los usás para aprender
            de otras personas. Es un servicio gratuito, sin fines de lucro y de código abierto, operado por {siteConfig.dataController}.
          </p>
        </section>

        <section>
          <h2>2. Quién puede usarlo</h2>
          <ul>
            <li>Personas de 18 años o más.</li>
            <li>
              Para pedir o dar clases tenés que acreditar que sos parte de una universidad (estudiante, docente o nodocente), verificando tu email
              institucional o, si no tenés, con una constancia que revisa el equipo. La constancia tiene que ser tuya, verdadera y reciente: usar una
              ajena o adulterada es motivo de suspensión.
            </li>
            <li>Una cuenta por persona. Los datos que cargues tienen que ser verdaderos y tuyos.</li>
            <li>Sos responsable de lo que pase con tu cuenta: no compartas el acceso.</li>
          </ul>
        </section>

        <section>
          <h2>3. Los créditos</h2>
          <ul>
            <li>1 crédito equivale a 1 hora de clase. Se ganan enseñando, se usan para aprender y se pueden regalar a otra persona, con un tope mensual.</li>
            <li>
              <strong className="text-foreground">No tienen valor monetario:</strong> no son dinero, no se compran, no se venden y no se cambian por plata,
              bienes ni favores. Ofrecer o pedir créditos a cambio de cualquiera de esas cosas está prohibido.
            </li>
            <li>Al acreditarte recibís un bono de bienvenida, una sola vez.</li>
            <li>Moderación puede corregir saldos si detecta fraude, errores o clases que no ocurrieron.</li>
            <li>Si borrás tu cuenta, tu saldo pasa al fondo solidario de la comunidad y no se puede recuperar.</li>
          </ul>
        </section>

        <section>
          <h2>4. Las clases</h2>
          <ul>
            <li>
              Por ahora todas las clases son <strong className="text-foreground">virtuales</strong>. Quien enseña elige la plataforma de videollamada (Meet,
              Zoom, Jitsi u otra), que es un servicio de terceros con sus propias condiciones. {siteConfig.name} no graba ni supervisa las clases.
            </li>
            <li>Al pedir una clase se reservan los créditos. Se pagan cuando quien aprende confirma que se dio, o automáticamente si nadie objeta a tiempo.</li>
            <li>Si no podés ir, cancelá antes del horario: los créditos reservados vuelven a quien iba a aprender.</li>
            <li>
              Si hubo un problema, avisalo desde “Sesiones”. Moderación decide si se paga o se devuelve, y esa decisión es final dentro de la plataforma.
            </li>
            <li>Para evitar abusos, hay un tope semanal de clases pagas entre las mismas dos personas.</li>
            <li>No uses {siteConfig.name} para organizar encuentros presenciales. Si igual decidís verte con alguien, es bajo tu responsabilidad.</li>
          </ul>
        </section>

        <section>
          <h2>5. Integridad académica</h2>
          <p>
            {siteConfig.name} es para <strong className="text-foreground">enseñar y aprender</strong>. Está prohibido:
          </p>
          <ul>
            <li>Hacer o pedir que te hagan trabajos prácticos, parciales, exámenes, informes o cualquier trabajo que se evalúe.</li>
            <li>Dar o pedir ayuda durante una evaluación en curso, o compartir sus consignas o respuestas.</li>
            <li>Cualquier otra conducta que viole el reglamento de tu universidad.</li>
          </ul>
        </section>

        <section>
          <h2>6. Conducta</h2>
          <p>Tratá a las demás personas con respeto. No se permite:</p>
          <ul>
            <li>Acoso, insultos, amenazas o discriminación de cualquier tipo.</li>
            <li>Contenido sexual o mensajes con fines románticos o sexuales.</li>
            <li>Spam, publicidad o venta de productos o servicios.</li>
            <li>Pedir o difundir datos personales de otras personas (teléfono, dirección, documentos) o pedir dinero.</li>
            <li>Hacerte pasar por otra persona, crear varias cuentas o intentar vulnerar la seguridad del sitio.</li>
          </ul>
        </section>

        <section>
          <h2>7. Reseñas</h2>
          <p>
            Después de una clase completada, cada persona puede calificar a la otra. Las reseñas tienen que ser honestas y sobre la clase. Son a ciegas: se
            publican cuando califican las dos personas o a los 7 días. Moderación puede quitar las que no cumplan estas reglas.
          </p>
        </section>

        <section>
          <h2>8. Reportes, bloqueos y sanciones</h2>
          <ul>
            <li>Podés reportar a una persona, un mensaje o una reseña, y bloquear a quien quieras. A la otra persona no le avisamos.</li>
            <li>
              Moderación revisa los reportes y puede quitar contenido, corregir créditos o suspender cuentas. Si te suspendemos, te avisamos por email y
              podés pedir que lo revisemos escribiendo a {contact}.
            </li>
          </ul>
        </section>

        <section>
          <h2>9. Tu contenido</h2>
          <p>
            Lo que publicás (perfil, mensajes, reseñas) sigue siendo tuyo. Nos das permiso para guardarlo y mostrarlo dentro de {siteConfig.name} a las
            personas que corresponda (por ejemplo, tu perfil a otras personas acreditadas o un mensaje a quien se lo mandaste) mientras tengas tu cuenta.
          </p>
        </section>

        <section>
          <h2>10. Responsabilidad</h2>
          <p>
            {siteConfig.name} se ofrece gratis y tal como está. Hacemos lo posible para que funcione bien, pero no garantizamos que esté siempre
            disponible ni los resultados académicos de las clases. Cada persona es responsable de lo que enseña, dice y acuerda con otras. En la medida
            que lo permita la ley, no respondemos por los daños que surjan de la relación entre las personas que usan la plataforma.
          </p>
        </section>

        <section>
          <h2>11. Tu cuenta y tus datos</h2>
          <p>
            Podés descargar tus datos y borrar tu cuenta cuando quieras desde “Cuenta”. Cómo tratamos tus datos se explica en la{" "}
            <Link href="/privacidad" className={linkClass}>
              Política de privacidad
            </Link>
            .
          </p>
        </section>

        <section>
          <h2>12. Cambios</h2>
          <p>
            Si cambiamos estos términos, publicamos la nueva versión acá, te avisamos por email y te pedimos que la aceptes la próxima vez que entres.
          </p>
        </section>

        <section>
          <h2>13. Ley aplicable</h2>
          <p>Estos términos se rigen por las leyes de la República Argentina.</p>
        </section>
      </div>
    </article>
  );
}
