import type { Metadata } from "next";
import { Suspense } from "react";

import { siteConfig } from "@/config/site";
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, safeFeedbackPage } from "@/lib/feedback";
import { requireMember } from "@/server/auth";
import { listMyFeedback } from "@/server/feedback";

import { FeedbackForm } from "./_components/feedback-form";

export const metadata: Metadata = {
  title: "Comentarios",
  robots: { index: false },
};

const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });

export default function FeedbackPage({ searchParams }: PageProps<"/comentarios">) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Comentarios</h1>
        <p className="mt-2 text-muted">
          {siteConfig.name} está en beta. Contanos qué no funciona, qué te falta o qué mejorarías: lo leemos todo y nos ayuda a decidir qué hacer
          primero.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Feedback searchParams={searchParams} />
      </Suspense>
      <p className="text-sm text-muted">
        Si el problema es con otra persona, usá “Reportar” en su perfil o en el chat: así lo ve moderación. También podés escribirnos a{" "}
        <a href={`mailto:${siteConfig.contactEmail}`} className="font-medium text-primary underline-offset-4 hover:underline">
          {siteConfig.contactEmail}
        </a>
        .
      </p>
    </div>
  );
}

async function Feedback({ searchParams }: { searchParams: PageProps<"/comentarios">["searchParams"] }) {
  await requireMember("/comentarios");
  const [params, mine] = await Promise.all([searchParams, listMyFeedback()]);

  return (
    <>
      <section aria-label="Mandar un comentario" className="rounded-2xl border border-border p-6">
        <FeedbackForm page={safeFeedbackPage(params.desde)} />
      </section>

      {mine.length > 0 ? (
        <section aria-labelledby="enviados" className="space-y-3">
          <h2 id="enviados" className="font-semibold">
            Lo que nos mandaste
          </h2>
          <ul className="space-y-3">
            {mine.map((item) => (
              <li key={item.id} className="space-y-2 rounded-2xl border border-border p-5">
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
                  <span className="font-medium text-foreground">{FEEDBACK_KINDS[item.kind]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{date.format(new Date(item.created_at))}</span>
                  <span aria-hidden="true">·</span>
                  <span>{FEEDBACK_STATUSES[item.status]}</span>
                </p>
                <p className="whitespace-pre-line">{item.body}</p>
                {item.reply ? (
                  <div className="rounded-xl bg-primary-soft p-4 text-sm">
                    <p className="font-medium">
                      Respuesta del equipo{item.replied_at ? ` · ${date.format(new Date(item.replied_at))}` : ""}
                    </p>
                    <p className="mt-1 whitespace-pre-line">{item.reply}</p>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
