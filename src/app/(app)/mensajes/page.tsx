import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { formatInboxTime } from "@/lib/chat";
import { getCurrentUser } from "@/server/auth";
import { listConversations } from "@/server/chat";
import { requestTime } from "@/server/clock";

export const metadata: Metadata = {
  title: "Mensajes",
  robots: { index: false },
};

const linkClass = "font-medium text-primary underline-offset-4 hover:underline";

export default function InboxPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Mensajes</h1>
        <p className="mt-2 text-muted">El chat con una persona se abre cuando una le pide una clase a la otra.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Inbox />
      </Suspense>
    </div>
  );
}

async function Inbox() {
  const user = await getCurrentUser();
  if (!user) redirect("/ingresar?next=/mensajes");
  const [conversations, now] = await Promise.all([listConversations(), requestTime()]);

  if (conversations.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-border p-6 text-muted">
        Todavía no tenés conversaciones.{" "}
        <Link href="/buscar" className={linkClass}>
          Buscá quién te enseñe
        </Link>{" "}
        y pedile una clase para empezar a hablar.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border rounded-2xl border border-border">
      {conversations.map((conversation) => (
        <li key={conversation.id}>
          <Link
            href={`/mensajes/${conversation.id}`}
            className="flex items-center gap-4 px-5 py-4 hover:bg-surface focus-visible:bg-surface focus-visible:outline-none"
          >
            <div className="min-w-0 flex-1">
              <p className={conversation.unread > 0 ? "font-semibold" : "font-medium"}>{conversation.otherName}</p>
              <p className={`truncate text-sm ${conversation.unread > 0 ? "text-foreground" : "text-muted"}`}>
                {conversation.lastBody
                  ? `${conversation.lastFromMe ? "Vos: " : ""}${conversation.lastBody}`
                  : "Todavía no se escribieron."}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-xs text-muted">{formatInboxTime(conversation.lastAt, now)}</span>
              {conversation.unread > 0 ? (
                <span className="grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                  {conversation.unread}
                  <span className="sr-only"> sin leer</span>
                </span>
              ) : null}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
