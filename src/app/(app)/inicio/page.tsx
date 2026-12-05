import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { listCampuses, listInstitutionChoices } from "@/server/accreditation";
import { getMyStaffRole } from "@/server/admin";
import { countPending } from "@/lib/sessions";
import { requireMember } from "@/server/auth";
import { requestTime } from "@/server/clock";
import { listMyAvailability } from "@/server/availability";
import { getMyCredits } from "@/server/credits";
import { listMyDocumentRequests } from "@/server/documents";
import { listBlocked } from "@/server/moderation";
import { listMySessions } from "@/server/sessions";
import { listCategories, listMySkills } from "@/server/skills";

import { UnblockButton } from "../_components/block-controls";

import { AvailabilitySection } from "./_components/availability-section";
import { CreditsSection } from "./_components/credits-section";
import { DocumentRequestForm, PendingDocument } from "./_components/document-request";
import { AccreditationForm, CampusPicker, DomainRequestForm, ProfileForm } from "./_components/forms";
import { SkillsSection } from "./_components/skills-section";

export const metadata: Metadata = {
  title: "Inicio",
  robots: { index: false },
};

export default function HomePage() {
  return (
    <Suspense fallback={<p className="text-muted">Cargando…</p>}>
      <Home />
    </Suspense>
  );
}

const section = "rounded-2xl border border-border p-6";
const sentOn = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: "America/Argentina/Buenos_Aires" });

async function Home() {
  const user = await requireMember("/inicio");

  const active = user.affiliations.filter((a) => a.status === "active");
  const pending = user.affiliations.filter((a) => a.status === "pending_domain");
  const needsCampus = active.filter((a) => !a.campusId && !a.campusLocked && a.institutionId);
  const campusOptions = new Map(
    await Promise.all(
      needsCampus.map(async (a) => [a.id, await listCampuses(a.institutionId as string)] as const),
    ),
  );
  const [skills, categories, credits, slots, sessions, blocked, staffRole] = await Promise.all([
    listMySkills(user.id),
    listCategories(),
    getMyCredits(user.id),
    listMyAvailability(user.id),
    listMySessions(user.id),
    listBlocked(),
    getMyStaffRole(),
  ]);
  // Sin acreditación activa: también se puede acreditar con una constancia.
  const [documents, institutions] =
    active.length === 0 ? await Promise.all([listMyDocumentRequests(), listInstitutionChoices()]) : [[], []];
  const latestDocument = documents[0];
  const pendingSessions = countPending(sessions, await requestTime());
  const firstName = user.displayName.split(" ")[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{firstName ? `¡Hola, ${firstName}!` : "¡Hola!"}</h1>
        <p className="mt-2 text-muted">Entraste como {user.email}.</p>
      </div>

      {staffRole ? (
        <Link href="/admin" className="block rounded-2xl border border-border px-5 py-3 text-sm font-medium hover:bg-surface">
          Panel de moderación →
        </Link>
      ) : null}

      {pendingSessions > 0 ? (
        <Link
          href="/sesiones"
          className="block rounded-2xl bg-primary-soft px-5 py-4 font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {pendingSessions === 1
            ? "Tenés 1 sesión que necesita tu respuesta"
            : `Tenés ${pendingSessions} sesiones que necesitan tu respuesta`}{" "}
          →
        </Link>
      ) : null}

      {credits ? (
        <section aria-labelledby="creditos" className={section}>
          <h2 id="creditos" className="mb-3 font-semibold">
            Tus créditos
          </h2>
          <CreditsSection summary={credits.summary} movements={credits.movements} />
        </section>
      ) : null}

      <section aria-labelledby="perfil" className={section}>
        <h2 id="perfil" className="mb-4 font-semibold">
          Tu perfil
        </h2>
        <ProfileForm displayName={user.displayName} roleType={user.roleType} />
      </section>

      <section aria-labelledby="acreditacion" className={section}>
        <h2 id="acreditacion" className="font-semibold">
          Acreditación
        </h2>

        {active.map((a) => (
          <div key={a.id} className="mt-3">
            <p className="text-muted">
              <span className="font-medium text-success">✓ Acreditado</span> en {a.institution}
              {a.campus ? ` – ${a.campus}` : ""} <span className="text-sm">({a.email ?? "con constancia"})</span>
            </p>
            {campusOptions.has(a.id) ? (
              <CampusPicker affiliationId={a.id} institution={a.institution ?? ""} campuses={campusOptions.get(a.id) ?? []} />
            ) : null}
          </div>
        ))}

        {pending.map((a) => (
          <DomainRequestForm key={a.id} domain={a.email?.split("@")[1] ?? ""} />
        ))}

        {active.length === 0 && pending.length === 0 ? (
          <div className="mt-3 space-y-4">
            <p className="text-muted">
              Para participar, confirmá que sos parte de una universidad con tu email institucional. Al acreditarte
              recibís 2 créditos de bienvenida para tus primeras clases.
            </p>
            <AccreditationForm />
          </div>
        ) : null}

        {active.length === 0 && latestDocument?.status === "pending" ? (
          <PendingDocument
            id={latestDocument.id}
            institution={latestDocument.campus ? `${latestDocument.institution} – ${latestDocument.campus}` : latestDocument.institution}
            sentOn={sentOn.format(new Date(latestDocument.created_at))}
          />
        ) : null}
        {active.length === 0 && latestDocument?.status !== "pending" ? (
          <details
            className="mt-5 rounded-xl border border-border p-4"
            open={latestDocument?.status === "rejected" || latestDocument?.status === "expired" ? true : undefined}
          >
            <summary className="cursor-pointer font-medium">¿No tenés email institucional? Acreditate con una constancia</summary>
            <div className="mt-4 space-y-4">
              {latestDocument?.status === "rejected" ? (
                <p className="rounded-xl bg-surface p-4 text-sm">
                  <span className="font-medium">No pudimos aprobar tu constancia</span>
                  {latestDocument.note ? `: ${latestDocument.note}` : "."} Podés mandar otra.
                </p>
              ) : null}
              {latestDocument?.status === "expired" ? (
                <p className="rounded-xl bg-surface p-4 text-sm">
                  Tu constancia anterior venció sin que la revisáramos. Perdón: mandala de nuevo.
                </p>
              ) : null}
              <p className="text-sm text-muted">
                Si tu universidad no te da un email, o todavía no lo reconocemos, subí una constancia y la revisamos a mano.
              </p>
              <DocumentRequestForm institutions={institutions} />
            </div>
          </details>
        ) : null}
      </section>

      <section aria-labelledby="habilidades" className={section}>
        <h2 id="habilidades" className="font-semibold">
          Tus habilidades
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted">
          Con esto te sugerimos personas en{" "}
          <Link href="/buscar" className="font-medium text-primary underline-offset-4 hover:underline">
            Buscar
          </Link>
          .
        </p>
        <SkillsSection skills={skills} categories={categories} />
      </section>

      <section aria-labelledby="disponibilidad" className={section}>
        <h2 id="disponibilidad" className="font-semibold">
          Cuándo podés enseñar
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted">
          Las sesiones son virtuales. Te van a poder pedir clases solo dentro de estas franjas, en hora de Argentina.
        </p>
        <AvailabilitySection slots={slots} />
      </section>

      {blocked.length > 0 ? (
        <section aria-labelledby="bloqueadas" className={section}>
          <h2 id="bloqueadas" className="font-semibold">
            Personas bloqueadas
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">No se ven en la búsqueda y no pueden escribirse ni pedirse clases.</p>
          <ul className="divide-y divide-border">
            {blocked.map((person) => (
              <li key={person.userId} className="flex items-center justify-between gap-3 py-2">
                <span>{person.name}</span>
                <UnblockButton userId={person.userId} name={person.name} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="rounded-2xl bg-accent-soft px-5 py-4 text-sm">
        <strong className="font-semibold">Estamos en beta.</strong> ¿Algo no funciona o se te ocurre una mejora?{" "}
        <Link href="/comentarios?desde=/inicio" className="font-medium text-primary underline underline-offset-2">
          Contanos
        </Link>
        .
      </p>
    </div>
  );
}
