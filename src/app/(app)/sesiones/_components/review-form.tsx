"use client";

import { useActionState, useId, useState } from "react";

import type { ActionState } from "../../inicio/actions";
import { reviewSessionAction } from "../actions";

const idle: ActionState = { status: "idle" };
const LABELS = ["", "Mala", "Regular", "Buena", "Muy buena", "Excelente"];

/** Calificación de 1 a 5 estrellas (radios accesibles) con comentario opcional. */
export function ReviewForm({ sessionId, otherName }: { sessionId: string; otherName: string }) {
  const [state, action, pending] = useActionState(reviewSessionAction, idle);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const commentId = useId();
  const shown = hover || rating;

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="sessionId" value={sessionId} />
      <fieldset>
        <legend className="text-sm font-medium">¿Cómo estuvo la clase con {otherName}?</legend>
        <div className="mt-1 flex items-center gap-1" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((value) => (
            <label key={value} className="cursor-pointer" onMouseEnter={() => setHover(value)}>
              <input
                type="radio"
                name="rating"
                value={value}
                required
                checked={rating === value}
                onChange={() => setRating(value)}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={`block text-3xl leading-none transition-colors peer-focus-visible:rounded peer-focus-visible:outline-2 peer-focus-visible:outline-ring ${
                  value <= shown ? "text-accent" : "text-border"
                }`}
              >
                ★
              </span>
              <span className="sr-only">
                {value} {value === 1 ? "estrella" : "estrellas"} ({LABELS[value]})
              </span>
            </label>
          ))}
          <span className="ml-2 text-sm text-muted" aria-hidden="true">
            {LABELS[shown]}
          </span>
        </div>
      </fieldset>
      <div className="space-y-1">
        <label htmlFor={commentId} className="block text-sm font-medium">
          Comentario <span className="font-normal text-muted">(opcional)</span>
        </label>
        <textarea
          id={commentId}
          name="comment"
          rows={2}
          maxLength={500}
          placeholder="¿Qué te sirvió? ¿Qué mejorarías?"
          className="block w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground shadow-xs placeholder:text-muted/70 focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40"
        />
      </div>
      <p className="text-xs text-muted">
        Es a ciegas: {otherName} ve tu reseña recién cuando califique o cuando pasen 7 días.
      </p>
      <button
        type="submit"
        disabled={pending || rating === 0}
        className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
      >
        Enviar reseña
      </button>
      {state.status === "error" ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
