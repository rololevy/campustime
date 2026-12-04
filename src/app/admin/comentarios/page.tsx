import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FEEDBACK_KINDS, type FeedbackStatus } from "@/lib/feedback";
import { listFeedback, requireStaff } from "@/server/admin";

import { FeedbackDecision } from "../_components/decision-forms";

export const metadata: Metadata = { title: "Comentarios" };

const date = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" });

const TABS: { key: string; status: FeedbackStatus; label: string; empty: string }[] = [
  { key: "nuevos", status: "new", label: "Nuevos", empty: "No hay comentarios nuevos." },
  { key: "vistos", status: "seen", label: "Vistos", empty: "No hay comentarios vistos sin resolver." },
  { key: "resueltos", status: "done", label: "Resueltos", empty: "Todavía no hay comentarios resueltos." },
];

export default function FeedbackAdminPage({ searchParams }: PageProps<"/admin/comentarios">) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Comentarios</h1>
        <p className="mt-1 text-sm text-muted">
          Lo que las personas nos cuentan sobre la plataforma. Si respondés, le llega por mail y lo ve en Comentarios, sin tu nombre.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Feedback searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Feedback({ searchParams }: { searchParams: PageProps<"/admin/comentarios">["searchParams"] }) {
  await requireStaff("/admin/comentarios");
  const params = await searchParams;
  const tab = TABS.find((t) => t.key === params.estado) ?? TABS[0];
  const items = await listFeedback(tab.status);

  return (
    <div className="space-y-4">
      <nav aria-label="Estado" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "nuevos" ? "/admin/comentarios" : `/admin/comentarios?estado=${t.key}`}
            aria-current={t.key === tab.key ? "page" : undefined}
            className="rounded-full border border-border px-4 py-1.5 text-sm font-medium hover:bg-surface aria-[current=page]:border-primary aria-[current=page]:bg-primary-soft"
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-muted">{tab.empty}</p>
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <li key={item.id} className="space-y-3 rounded-2xl border border-border p-5">
              <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
                <span className="font-medium text-foreground">{FEEDBACK_KINDS[item.kind]}</span>
                <span aria-hidden="true">·</span>
                <span>{item.display_name}</span>
                <span aria-hidden="true">·</span>
                <span>{date.format(new Date(item.created_at))}</span>
                {item.page ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      desde <code className="text-foreground">{item.page}</code>
                    </span>
                  </>
                ) : null}
              </p>
              <p className="whitespace-pre-line">{item.body}</p>
              {item.reply ? (
                <div className="rounded-xl bg-primary-soft p-4 text-sm">
                  <p className="font-medium">
                    Respuesta{item.replier_name ? ` de ${item.replier_name}` : ""}
                    {item.replied_at ? ` · ${date.format(new Date(item.replied_at))}` : ""}
                  </p>
                  <p className="mt-1 whitespace-pre-line">{item.reply}</p>
                </div>
              ) : null}
              <FeedbackDecision id={item.id} status={item.status} canReply={item.user_id !== null} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
