import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import * as z from "zod";

import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { getCurrentUser } from "@/server/auth";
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

export default function ConversationPage({ params }: PageProps<"/mensajes/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Cargando…</p>}>
      <ConversationView params={params} />
    </Suspense>
  );
}

async function ConversationView({ params }: { params: PageProps<"/mensajes/[id]">["params"] }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/ingresar?next=/mensajes/${encodeURIComponent(id)}`);
  if (!z.uuid().safeParse(id).success) notFound();

  const [conversation, now] = await Promise.all([getConversation(id, user.id), requestTime()]);
  if (!conversation) notFound();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/mensajes" className={`text-sm ${linkClass}`}>
          ← Mensajes
        </Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">
          <Link href={`/personas/${conversation.otherId}`} className="underline-offset-4 hover:underline">
            {conversation.otherName}
          </Link>
        </h1>
        <p className="mt-1 text-sm text-muted">
          Coordiná los detalles de la clase. Para pedir, aceptar o confirmar, usá{" "}
          <Link href="/sesiones" className={linkClass}>
            Sesiones
          </Link>
          .
        </p>
        {conversation.blockedByMe ? (
          <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
            <p>Bloqueaste a {conversation.otherName}. No pueden escribirse.</p>
            <UnblockButton userId={conversation.otherId} name={conversation.otherName} />
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <ReportButton reportedId={conversation.otherId} reportedName={conversation.otherName} context="profile" />
            <BlockButton userId={conversation.otherId} name={conversation.otherName} />
          </div>
        )}
      </div>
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
