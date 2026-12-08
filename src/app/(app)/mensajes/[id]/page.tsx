import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import * as z from "zod";

import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { requireMember } from "@/server/auth";
import { getConversation } from "@/server/chat";
import { requestTime } from "@/server/clock";

import { BlockButton, UnblockButton } from "../../_components/block-controls";
import { ReportButton } from "../../_components/report-button";

import { ChatRoom } from "./_components/chat-room";

export const metadata: Metadata = {
  title: "Chat",
  robots: { index: false },
};

const linkClass = "font-medium text-primary underline-offset-4 hover:underline";

/** Una sola consulta por pedido, aunque la usen las dos partes de la página. */
const loadConversation = cache(async (id: string) => {
  const user = await requireMember(`/mensajes/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();
  const [conversation, now] = await Promise.all([getConversation(id, user.id), requestTime()]);
  if (!conversation) notFound();
  return { conversation, now };
});

// Lo fijo (volver, la explicación) sale enseguida; el nombre y el chat llegan después.
export default function ConversationPage({ params }: PageProps<"/mensajes/[id]">) {
  return (
    <div className="space-y-6">
      <div>
        <Link href="/mensajes" className={`text-sm ${linkClass}`}>
          ← Mensajes
        </Link>
        <Suspense fallback={<p className="mt-3 h-8 text-2xl text-muted">Cargando…</p>}>
          <Title params={params} />
        </Suspense>
        <p className="mt-1 text-sm text-muted">
          Coordiná los detalles de la clase. Para pedir, aceptar o confirmar, usá{" "}
          <Link href="/sesiones" className={linkClass}>
            Sesiones
          </Link>
          .
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando mensajes…</p>}>
        <ConversationView params={params} />
      </Suspense>
    </div>
  );
}

async function Title({ params }: { params: PageProps<"/mensajes/[id]">["params"] }) {
  const { id } = await params;
  const { conversation } = await loadConversation(id);
  return (
    <h1 className="mt-3 text-2xl font-semibold tracking-tight">
      <Link href={`/personas/${conversation.otherId}`} className="underline-offset-4 hover:underline">
        {conversation.otherName}
      </Link>
    </h1>
  );
}

async function ConversationView({ params }: { params: PageProps<"/mensajes/[id]">["params"] }) {
  const { id } = await params;
  const { conversation, now } = await loadConversation(id);

  return (
    <div className="space-y-6">
      {conversation.blockedByMe ? (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
          <p>Bloqueaste a {conversation.otherName}. No pueden escribirse.</p>
          <UnblockButton userId={conversation.otherId} name={conversation.otherName} />
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <ReportButton reportedId={conversation.otherId} reportedName={conversation.otherName} context="profile" />
          <BlockButton userId={conversation.otherId} name={conversation.otherName} />
        </div>
      )}
      <ChatRoom
        other={{ id: conversation.otherId, name: conversation.otherName }}
        canWrite={!conversation.blockedByMe}
        conversationId={conversation.id}
        messages={conversation.messages}
        nowMs={now.getTime()}
        realtime={getSupabasePublicConfig()}
      />
    </div>
  );
}
