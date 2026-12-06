import type { Metadata } from "next";
import Link from "next/link";

import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Política de privacidad",
  description: `Qué datos guarda ${siteConfig.name}, para qué los usa, quién los ve y cómo ejercer tus derechos.`,
};

const strong = "text-foreground";
const linkClass = "font-medium text-primary underline underline-offset-2";

export default function PrivacyPage() {
  const contact = siteConfig.contactEmail;

  return (
    <article className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <header className="border-b border-border pb-8">
        <p className="text-sm font-semibold tracking-wide text-primary uppercase">Versión {siteConfig.legalVersion}</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">Política de privacidad</h1>
        <p className="mt-4 text-lg text-muted">
          Qué datos guardamos, para qué, quién los ve y cómo podés descargarlos o borrarlos. La escribimos para que se entienda; si algo no queda claro,
          preguntanos.
        </p>
      </header>

      <div className="mt-10 space-y-10 leading-relaxed [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-2 [&_p]:mt-3 [&_p]:text-muted [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-muted">
        <section>
          <h2>Quién es responsable de tus datos</h2>
          <p>
            Responsable de la base de datos: <strong className={strong}>{siteConfig.dataController}</strong>. Contacto:{" "}
            <a href={`mailto:${contact}`} className={linkClass}>
              {contact}
            </a>
            .
          </p>
        </section>

        <section>
          <h2>Qué datos guardamos</h2>
          <ul>
            <li>
              <strong className={strong}>Para entrar:</strong> tu email de ingreso (si usás Google, también el nombre que te muestra Google). No usamos
              contraseñas.
            </li>
            <li>
              <strong className={strong}>Tu perfil:</strong> nombre, rol (estudiante, docente o nodocente), lo que podés enseñar y querés aprender, tu nivel y
              tus horarios.
            </li>
            <li>
              <strong className={strong}>Tu acreditación:</strong> el email institucional que verificás y la universidad y sede que corresponden. Si te
              acreditás con una constancia: el archivo que subís (puede mostrar tu DNI o tu número de legajo) solo hasta que lo revisamos, el resultado de
              la revisión y una huella del archivo (un código que no permite reconstruirlo) para que la misma constancia no acredite otra cuenta.
            </li>
            <li>
              <strong className={strong}>Tu actividad:</strong> clases pedidas y dadas (fecha, duración, mensaje y link de la videollamada), mensajes del
              chat, reseñas, créditos y sus movimientos, reportes y bloqueos que hagas, y los comentarios que nos mandes sobre la plataforma (con la
              pantalla desde la que los mandaste).
            </li>
            <li>
              <strong className={strong}>Certificados de horas enseñadas:</strong> si descargás uno, guardamos lo que dice (tu nombre, tu universidad,
              tus horas, clases y materias, sin los nombres de quienes aprendieron con vos) junto con su código de verificación.
            </li>
            <li>
              <strong className={strong}>Notificaciones:</strong> si las activás en un dispositivo, la dirección que tu navegador nos da para mandarle
              avisos y las claves para cifrarlos.
            </li>
            <li>
              <strong className={strong}>Lista de espera:</strong> si te anotaste antes del lanzamiento, los datos de ese formulario.
            </li>
            <li>
              <strong className={strong}>Datos técnicos:</strong> cookies de sesión (para mantenerte adentro), los registros que guardan nuestros
              proveedores al prestar el servicio (como la dirección IP) y los reportes de errores del sitio.
            </li>
          </ul>
          <p>
            No te pedimos DNI, teléfono ni domicilio (si una constancia los muestra, se borra apenas la revisamos), y no usamos cookies de publicidad ni
            de seguimiento.
          </p>
        </section>

        <section>
          <h2>Para qué los usamos</h2>
          <ul>
            <li>Hacer funcionar {siteConfig.name}: acreditarte, sugerirte personas, coordinar clases, el chat y los créditos.</li>
            <li>Cuidar la comunidad: revisar reportes, resolver disputas y evitar fraudes.</li>
            <li>Mandarte emails sobre tu actividad (pedidos, confirmaciones, avisos de moderación). No mandamos publicidad.</li>
            <li>
              Si activás las notificaciones, avisarte en ese dispositivo de mensajes nuevos y cambios en tus clases. El aviso de un mensaje muestra
              quién te escribió y el comienzo del mensaje en la pantalla del dispositivo.
            </li>
            <li>Leer y responder los comentarios que nos mandás, para mejorar el servicio.</li>
            <li>Emitir los certificados de horas enseñadas que pidas y permitir que quien los reciba compruebe que son auténticos.</li>
            <li>Estadísticas agregadas, sin identificarte, para mejorar el servicio.</li>
          </ul>
          <p>No vendemos tus datos ni los cedemos a terceros para publicidad.</p>
        </section>

        <section>
          <h2>Quién ve qué</h2>
          <ul>
            <li>
              Tu nombre, rol, universidad, sede, habilidades, horarios, clases dadas y reseñas recibidas los ven otras personas acreditadas. Si hay un
              bloqueo entre dos personas, dejan de verse.
            </li>
            <li>
              <strong className={strong}>Tu email nunca se muestra</strong> a otras personas.
            </li>
            <li>Los mensajes los ven solo las dos personas de la conversación.</li>
            <li>
              Quien tenga el código de un certificado tuyo (por ejemplo, porque se lo diste) puede ver en el sitio lo que dice ese certificado, y nada
              más.
            </li>
            <li>
              Moderación ve los reportes, con una copia del mensaje o la reseña reportada, y los datos necesarios para resolver disputas. No lee los chats.
            </li>
            <li>El equipo lee los comentarios que nos mandás, con tu nombre pero sin tu email, y te puede responder por la app y por mail.</li>
            <li>
              Si mandás una constancia, la ve solo quien administra {siteConfig.name} (con verificación en dos pasos), para decidir. Nadie más puede
              abrirla, ni siquiera vos después de subirla.
            </li>
            <li>
              Quien opera {siteConfig.name} tiene acceso técnico a la base de datos y lo usa solo para mantenimiento, seguridad o si lo exige la ley.
            </li>
          </ul>
        </section>

        <section>
          <h2>Con qué base legal</h2>
          <p>
            Con tu consentimiento, que nos das al aceptar esta política, conforme a la Ley 25.326 de Protección de los Datos Personales. Podés retirarlo
            cuando quieras borrando tu cuenta.
          </p>
        </section>

        <section>
          <h2>Dónde se guardan y quiénes nos ayudan</h2>
          <ul>
            <li>
              <strong className={strong}>Supabase</strong>: base de datos, ingreso, chat en tiempo real y archivos (las constancias mientras se revisan),
              con servidores en São Paulo, Brasil.
            </li>
            <li>
              <strong className={strong}>Vercel</strong>: alojamiento del sitio, con servidores en São Paulo y una red de distribución que incluye Estados
              Unidos.
            </li>
            <li>
              <strong className={strong}>Brevo</strong>: envío de emails, en la Unión Europea.
            </li>
            <li>
              <strong className={strong}>El servicio de notificaciones de tu navegador</strong> (Google, Mozilla, Apple o Microsoft, según cuál uses),
              solo si activás las notificaciones: recibe cada aviso cifrado y lo entrega a tu dispositivo, sin poder leerlo.
            </li>
            <li>
              <strong className={strong}>Cloudflare</strong>: dominio, verificación anti-bots (Turnstile), reenvío del email de contacto y copias de
              seguridad cifradas de la base (R2, en Estados Unidos).
            </li>
            <li>
              <strong className={strong}>Sentry</strong>: registro de errores técnicos del sitio, en la Unión Europea (Alemania). Antes de enviarse se
              les quitan emails, cookies, direcciones IP y códigos de acceso; de vos solo queda un identificador interno.
            </li>
            <li>
              <strong className={strong}>Google</strong>: solo si elegís entrar con tu cuenta de Google.
            </li>
          </ul>
          <p>
            Al aceptar esta política autorizás que tus datos se guarden en servidores fuera de la Argentina, con proveedores que aplican medidas de
            seguridad técnicas y organizativas. Los usamos solo para operar {siteConfig.name}. Los links de videollamada llevan a servicios de terceros
            (Meet, Zoom, Jitsi u otros) que tienen sus propias políticas.
          </p>
        </section>

        <section>
          <h2>Cuánto tiempo los conservamos</h2>
          <ul>
            <li>Mientras tengas tu cuenta.</li>
            <li>
              Si la borrás, eliminamos tu perfil, tus afiliaciones, habilidades, horarios, clases, chats, reseñas y bloqueos. Las clases pendientes se
              cancelan y los créditos reservados vuelven a cada persona.
            </li>
            <li>
              Se conservan sin tu identificación: los movimientos de créditos (para que los saldos del resto sigan en orden), los reportes que hiciste, los
              comentarios que nos mandaste y el registro de acciones de moderación.
            </li>
            <li>Los datos de la lista de espera, hasta doce meses después de que abramos la beta, o hasta que borres tu cuenta.</li>
            <li>Los certificados, mientras tengas tu cuenta. Si la borrás, se borran y dejan de poder verificarse.</li>
            <li>
              Lo de las notificaciones de un dispositivo, hasta que las desactives, salgas de la cuenta en ese dispositivo o el navegador las descarte.
            </li>
            <li>
              El archivo de una constancia, hasta que la revisamos. Si en 30 días nadie la revisó, la descartamos y también se borra. El resultado (aprobada
              o rechazada, con el motivo) se guarda mientras tengas tu cuenta.
            </li>
            <li>
              Las copias de seguridad cifradas se guardan 30 días: si borrás tu cuenta, tus datos desaparecen también de ellas a más tardar 30 días después.
            </li>
          </ul>
        </section>

        <section>
          <h2>Cómo los protegemos</h2>
          <p>
            Todo viaja cifrado (HTTPS). No guardamos contraseñas. La base de datos controla qué puede ver cada persona fila por fila, y el equipo de
            moderación entra al panel con verificación en dos pasos. Hacemos una copia de seguridad cifrada por noche; solo se puede descifrar con
            una clave que no está guardada en ningún servidor.
          </p>
        </section>

        <section>
          <h2>Tus derechos</h2>
          <ul>
            <li>
              <strong className={strong}>Acceso:</strong> descargá todos tus datos desde{" "}
              <Link href="/cuenta" className={linkClass}>
                Cuenta
              </Link>
              .
            </li>
            <li>
              <strong className={strong}>Rectificación:</strong> editá tu perfil desde tu inicio.
            </li>
            <li>
              <strong className={strong}>Supresión:</strong> borrá tu cuenta desde{" "}
              <Link href="/cuenta" className={linkClass}>
                Cuenta
              </Link>
              .
            </li>
          </ul>
          <p>
            También podés pedirlo escribiendo a {contact}. Respondemos los pedidos de acceso dentro de los 10 días corridos y los de rectificación o
            supresión dentro de los 5 días hábiles, como establece la ley.
          </p>
          <p className="rounded-2xl border border-border bg-surface p-5 text-sm">
            El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos no inferiores a
            seis meses, salvo que se acredite un interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3 de la Ley N° 25.326. La
            AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley N° 25.326, tiene la atribución de atender las
            denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de
            protección de datos personales.
          </p>
        </section>

        <section>
          <h2>Menores de edad</h2>
          <p>{siteConfig.name} es solo para personas de 18 años o más.</p>
        </section>

        <section>
          <h2>Cambios en esta política</h2>
          <p>
            Si la cambiamos, publicamos la nueva versión acá con su fecha, te avisamos por email y te pedimos que la aceptes la próxima vez que entres.
          </p>
        </section>
      </div>
    </article>
  );
}
