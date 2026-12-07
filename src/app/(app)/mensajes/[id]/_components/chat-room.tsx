"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";

import { dayLabel, formatClock, linkify, MAX_MESSAGE_LENGTH, UNREAD_CHANGED_EVENT, type ChatMessage } from "@/lib/chat";
import { localDate } from "@/lib/scheduling";

import { ReportButton } from "../../../_components/report-button";
import { markReadAction, sendMessageAction } from "../../actions";

const FALLBACK_REFRESH_MS = 15_000;

async function loadSupabase(config: { url: string; publishableKey: string }) {
  const { createBrowserSupabase } = await import("@/lib/supabase/browser");
  return createBrowserSupabase(config);
}

type Props = {
  conversationId: string;
  /** La otra persona (para reportar sus mensajes). */
  other: { id: string; name: string };
  /** false si bloqueé a la otra persona: no se muestra el cuadro para escribir. */
  canWrite: boolean;
  messages: ChatMessage[];
  /** Hora del servidor (para "Hoy"/"Ayer" sin diferencias al hidratar). */
  nowMs: number;
  /** Configuración pública de Supabase para Realtime; sin ella, se refresca cada 15 s. */
  realtime: { url: string; publishableKey: string } | null;
};

export function ChatRoom({ conversationId, other, canWrite, messages, nowMs, realtime }: Props) {
  const router = useRouter();
  const [optimistic, addOptimistic] = useOptimistic(messages, (state, message: ChatMessage) => [...state, message]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [sending, startSending] = useTransition();
  const [live, setLive] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const inputId = useId();

  // Tiempo real: ante un mensaje nuevo, se vuelve a pedir la página al servidor.
  // El cliente de Supabase (~70 KB) se baja recién acá: así no viaja con cada
  // página que tiene un link al chat (Next precarga el código de esas rutas).
  useEffect(() => {
    if (!realtime) return;
    let supabase: Awaited<ReturnType<typeof loadSupabase>> | null = null;
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    (async () => {
      supabase = await loadSupabase(realtime);
      if (cancelled) return;
      const { data } = await supabase.auth.getSession();
      if (cancelled || !data.session) return;
      await supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel(`chat:${conversationId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
          () => router.refresh(),
        )
        .subscribe((status) => setLive(status === "SUBSCRIBED"));
    })();
    return () => {
      cancelled = true;
      setLive(false);
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [conversationId, realtime, router]);

  // Plan B si Realtime no conecta.
  useEffect(() => {
    if (live) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, FALLBACK_REFRESH_MS);
    return () => clearInterval(timer);
  }, [live, router]);

  // Al llegar mensajes: marcar como leídos y bajar hasta el último.
  const lastId = messages.at(-1)?.id;
  useEffect(() => {
    void markReadAction(conversationId).then(() => window.dispatchEvent(new Event(UNREAD_CHANGED_EVENT)));
  }, [conversationId, lastId]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [optimistic.length]);

  function send() {
    const body = text.trim();
    if (!body || sending) return;
    setError(undefined);
    startSending(async () => {
      addOptimistic({ id: `pending-${Date.now()}`, body, mine: true, createdAt: new Date().toISOString(), pending: true });
      setText("");
      const result = await sendMessageAction(conversationId, body);
      if (result.status === "error") {
        setError(result.message);
        setText(body);
      }
    });
  }

  const now = new Date(nowMs);
  return (
    // data-realtime: si la suscripción en tiempo real está activa (lo usan las pruebas de navegador).
    <div className="flex flex-col" data-realtime={live ? "conectado" : "desconectado"}>
      {optimistic.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted">
          Todavía no se escribieron. Pueden coordinar acá los detalles de la clase.
        </p>
      ) : (
        <ol className="space-y-2" aria-label="Mensajes">
          {optimistic.map((message, index) => {
            const previous = optimistic[index - 1];
            const newDay = !previous || localDate(new Date(previous.createdAt)) !== localDate(new Date(message.createdAt));
            return (
              <Fragment key={message.id}>
                {newDay ? (
                  <li aria-hidden="true" className="py-2 text-center text-xs font-medium text-muted">
                    {dayLabel(message.createdAt, now)}
                  </li>
                ) : null}
                <li className={`group flex items-end gap-2 ${message.mine ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2 sm:max-w-[70%] ${
                      message.mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-surface"
                    } ${message.pending ? "opacity-70" : ""}`}
                  >
                    <span className="sr-only">{message.mine ? "Vos" : "Otra persona"}: </span>
                    <p className="break-words whitespace-pre-wrap">
                      {linkify(message.body).map((segment, i) =>
                        segment.type === "link" ? (
                          <a
                            key={i}
                            href={segment.value}
                            target="_blank"
                            rel="nofollow noopener noreferrer"
                            className="underline underline-offset-2"
                          >
                            {segment.value}
                          </a>
                        ) : (
                          <Fragment key={i}>{segment.value}</Fragment>
                        ),
                      )}
                    </p>
                    <p className={`mt-0.5 text-right text-[11px] ${message.mine ? "text-primary-foreground/75" : "text-muted"}`}>
                      {message.pending ? "Enviando…" : formatClock(message.createdAt)}
                    </p>
                  </div>
                  {!message.mine ? (
                    // Visible al pasar el mouse o con el teclado; siempre en pantallas táctiles.
                    <span className="opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                      <ReportButton reportedId={other.id} reportedName={other.name} context="message" contextId={message.id} variant="link" />
                    </span>
                  ) : null}
                </li>
              </Fragment>
            );
          })}
        </ol>
      )}
      <div ref={bottom} />

      {canWrite ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
          className="sticky bottom-0 mt-4 border-t border-border bg-background pt-3 pb-4"
        >
          <label htmlFor={inputId} className="sr-only">
            Tu mensaje
          </label>
          <div className="flex items-end gap-2">
            <textarea
              id={inputId}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  send();
                }
              }}
              rows={1}
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder="Escribí un mensaje…"
              className="field-sizing-content block max-h-40 min-h-11 w-full resize-none rounded-2xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground shadow-xs placeholder:text-muted focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40"
            />
            <button
              type="submit"
              disabled={sending || text.trim().length === 0}
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
            >
              Enviar
            </button>
          </div>
          {error ? (
            <p role="alert" className="mt-2 text-sm font-medium text-danger">
              {error}
            </p>
          ) : (
            <p className="mt-1.5 text-xs text-muted">Enter para enviar · Shift + Enter para un salto de línea</p>
          )}
        </form>
      ) : null}
    </div>
  );
}
