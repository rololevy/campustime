import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import * as z from "zod";

import { WEEKDAYS } from "@/lib/availability";
import { displayNameOrFallback, memberSubtitle, skillLabel } from "@/lib/matching";
import { ratingSummary } from "@/lib/reviews";
import { getCurrentUser } from "@/server/auth";
import { conversationsByPerson } from "@/server/chat";
import { requestTime } from "@/server/clock";
import { getMyCredits } from "@/server/credits";
import { getMember } from "@/server/matching";
import { listMemberReviews } from "@/server/reviews";

import { BlockButton, UnblockButton } from "../../_components/block-controls";
import { ReportButton } from "../../_components/report-button";

import { DonateForm } from "./_components/donate-form";
import { RequestForm } from "./_components/request-form";

export const metadata: Metadata = {
  title: "Perfil",
  robots: { index: false },
};

const section = "rounded-2xl border border-border p-6";
const chip = "rounded-full border border-border bg-surface px-3 py-1 text-sm";
const linkClass = "font-medium text-primary underline-offset-4 hover:underline";
const reviewDate = new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" });

export default function MemberPage({ params, searchParams }: PageProps<"/personas/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Cargando…</p>}>
      <MemberView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function MemberView({
  params,
  searchParams,
}: {
  params: PageProps<"/personas/[id]">["params"];
  searchParams: PageProps<"/personas/[id]">["searchParams"];
}) {
  const [{ id }, { habilidad }] = await Promise.all([params, searchParams]);
  const user = await getCurrentUser();
  if (!user) redirect(`/ingresar?next=/personas/${encodeURIComponent(id)}`);
  if (!z.uuid().safeParse(id).success) notFound();

  const [result, credits, now, chats, reviews] = await Promise.all([
    getMember(id),
    getMyCredits(user.id),
    requestTime(),
    conversationsByPerson(),
    listMemberReviews(id),
  ]);
  if (!result.ok) {
    if (result.reason === "not_found") notFound();
    return (
      <p className="rounded-2xl border border-border p-6 text-muted">
        {result.reason === "not_accredited" ? (
          <>
            Para ver perfiles, primero acreditá que sos parte de una universidad.{" "}
            <Link href="/inicio" className={linkClass}>
              Acreditarme
            </Link>
          </>
        ) : (
          "No pudimos cargar el perfil. Probá de nuevo en un rato."
        )}
      </p>
    );
  }

  const member = result.member;
  const isMe = member.id === user.id;
  const subtitle = memberSubtitle(member);
  const name = displayNameOrFallback(member.displayName);
  const blocked = member.blockedByMe;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/buscar" className={`text-sm ${linkClass}`}>
          ← Volver a buscar
        </Link>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">{displayNameOrFallback(member.displayName)}</h1>
        {subtitle ? <p className="mt-1 text-muted">{subtitle}</p> : null}
        <p className="mt-1 text-sm text-muted">
          {member.sessionsGiven > 0
            ? `Dio ${member.sessionsGiven} ${member.sessionsGiven === 1 ? "clase" : "clases"} en CampusTime.`
            : "Todavía no dio clases en CampusTime."}
          {ratingSummary(member.rating, member.reviews) ? (
            <span className="ml-2 font-medium text-foreground">{ratingSummary(member.rating, member.reviews)}</span>
          ) : null}
        </p>
        {member.bio ? <p className="mt-4 whitespace-pre-line">{member.bio}</p> : null}
        {blocked ? (
          <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
            <p>Bloqueaste a {name}. No se ven en la búsqueda y no pueden escribirse ni pedirse clases.</p>
            <UnblockButton userId={member.id} name={name} />
          </div>
        ) : null}
        {chats.has(member.id) && !blocked ? (
          <Link
            href={`/mensajes/${chats.get(member.id)}`}
            className="mt-4 inline-flex h-10 items-center rounded-full border border-border px-4 text-sm font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Mandale un mensaje
          </Link>
        ) : null}
        {isMe ? (
          <p className="mt-4 rounded-xl bg-primary-soft px-4 py-3 text-sm">
            Así ven tu perfil las demás personas. Lo editás desde tu{" "}
            <Link href="/inicio" className={linkClass}>
              inicio
            </Link>
            .
          </p>
        ) : null}
      </div>

      <section aria-labelledby="ensena" className={section}>
        <h2 id="ensena" className="font-semibold">
          Puede enseñar
        </h2>
        {member.teaches.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {member.teaches.map((skill) => (
              <li key={skill.id}>
                <span className={chip}>{skillLabel(skill)}</span>
                {skill.description ? <p className="mt-1 ml-3 text-sm text-muted">{skill.description}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">Todavía no cargó nada.</p>
        )}
      </section>

      <section aria-labelledby="horarios" className={section}>
        <h2 id="horarios" className="font-semibold">
          Cuándo puede enseñar
        </h2>
        {member.availability.length > 0 ? (
          <>
            <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
              {WEEKDAYS.map((day, index) => {
                const slots = member.availability.filter((slot) => slot.weekday === index + 1);
                if (slots.length === 0) return null;
                return (
                  <div key={day} className="contents">
                    <dt className="font-medium">{day}</dt>
                    <dd className="mb-2 text-muted tabular-nums sm:mb-0">
                      {slots.map((slot) => `${slot.start} a ${slot.end}`).join(" · ")}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <p className="mt-3 text-xs text-muted">Hora de Argentina.</p>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted">Todavía no cargó horarios, así que por ahora no se le pueden pedir clases.</p>
        )}
      </section>

      {!isMe && !blocked && member.teaches.length > 0 && member.availability.length > 0 ? (
        <section aria-labelledby="pedir" className={section}>
          <h2 id="pedir" className="mb-4 font-semibold">
            Pedile una clase
          </h2>
          <RequestForm
            teacherId={member.id}
            teacherName={displayNameOrFallback(member.displayName)}
            skills={member.teaches.map(({ id: skillId, name }) => ({ id: skillId, name }))}
            availability={member.availability}
            nowMs={now.getTime()}
            availableMinutes={credits ? credits.summary.available : null}
            defaultSkillId={typeof habilidad === "string" ? habilidad : undefined}
          />
        </section>
      ) : null}

      <section aria-labelledby="aprende" className={section}>
        <h2 id="aprende" className="font-semibold">
          Quiere aprender
        </h2>
        {member.learns.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {member.learns.map((skill) => (
              <li key={skill.id} className={chip}>
                {skill.name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">Todavía no cargó nada.</p>
        )}
      </section>

      <section aria-labelledby="resenas" className={section}>
        <h2 id="resenas" className="font-semibold">
          Reseñas
        </h2>
        {reviews.length > 0 ? (
          <ul className="mt-3 divide-y divide-border">
            {reviews.map((review) => (
              <li key={review.id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <p>
                  <span className="text-accent" aria-hidden="true">
                    {"★".repeat(review.rating)}
                  </span>
                  <span className="text-border" aria-hidden="true">
                    {"★".repeat(5 - review.rating)}
                  </span>
                  <span className="sr-only">{review.rating} de 5 estrellas</span>
                </p>
                {review.comment ? <p className="whitespace-pre-line">{review.comment}</p> : null}
                <p className="text-sm text-muted">
                  {review.reviewerName} · {review.revieweeRole === "teacher" ? `aprendió ${review.skillName}` : `le enseñó ${review.skillName}`} ·{" "}
                  {reviewDate.format(new Date(review.createdAt))}
                </p>
                {review.reviewerId !== user.id ? (
                  <ReportButton reportedId={review.reviewerId} reportedName={review.reviewerName} context="review" contextId={review.id} variant="link" />
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">Todavía no tiene reseñas publicadas.</p>
        )}
      </section>

      {!isMe && !blocked && credits ? (
        <section aria-labelledby="regalar" className={section}>
          <h2 id="regalar" className="mb-3 font-semibold">
            Regalar créditos
          </h2>
          <DonateForm toUserId={member.id} name={displayNameOrFallback(member.displayName)} availableMinutes={credits.summary.available} />
        </section>
      ) : null}

      {!isMe ? (
        <section aria-labelledby="seguridad" className={section}>
          <h2 id="seguridad" className="font-semibold">
            ¿Algo no está bien?
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            Si {name} te incomodó o no respeta las reglas, podés hacer un reporte o bloquear. En ningún caso le avisamos.
          </p>
          <div className="flex flex-wrap gap-2">
            <ReportButton reportedId={member.id} reportedName={name} context="profile" />
            {!blocked ? <BlockButton userId={member.id} name={name} /> : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
