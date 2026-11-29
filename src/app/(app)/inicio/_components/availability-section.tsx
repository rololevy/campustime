"use client";

import { useActionState } from "react";

import { formatTime, TIME_OPTIONS, WEEKDAYS, type Slot } from "@/lib/availability";

import type { ActionState } from "../actions";
import { addSlot, removeSlot } from "../availability-actions";

const selectClass =
  "block rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40";
const buttonClass =
  "inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-70";
const idle: ActionState = { status: "idle" };

export function AvailabilitySection({ slots }: { slots: Slot[] }) {
  const [state, action, pending] = useActionState(addSlot, idle);

  return (
    <div className="space-y-5">
      <dl className="divide-y divide-border rounded-xl border border-border">
        {WEEKDAYS.map((day, index) => {
          const daySlots = slots.filter((slot) => slot.weekday === index + 1);
          return (
            <div key={day} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
              <dt className="w-24 text-sm font-medium">{day}</dt>
              <dd className="flex flex-1 flex-wrap gap-2">
                {daySlots.length === 0 ? (
                  <span className="text-sm text-muted">—</span>
                ) : (
                  daySlots.map((slot) => {
                    const label = `${formatTime(slot.start)} a ${formatTime(slot.end)}`;
                    return (
                      <span
                        key={slot.id}
                        className="flex items-center gap-1 rounded-full border border-border bg-surface py-0.5 pr-1 pl-3 text-sm tabular-nums"
                      >
                        {label}
                        <form action={removeSlot}>
                          <input type="hidden" name="slotId" value={slot.id} />
                          <button
                            type="submit"
                            aria-label={`Quitar ${day} de ${label}`}
                            className="grid size-7 place-items-center rounded-full text-muted hover:bg-surface-strong hover:text-foreground"
                          >
                            ×
                          </button>
                        </form>
                      </span>
                    );
                  })
                )}
              </dd>
            </div>
          );
        })}
      </dl>

      <form action={action} className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-sm font-medium">
          <span className="block">Día</span>
          <select name="weekday" required defaultValue="" className={selectClass}>
            <option value="" disabled>
              Elegí
            </option>
            {WEEKDAYS.map((day, index) => (
              <option key={day} value={index + 1}>
                {day}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span className="block">Desde</span>
          <select name="start" defaultValue="18:00" className={`${selectClass} tabular-nums`}>
            {TIME_OPTIONS.slice(0, -1).map((time) => (
              <option key={time}>{time}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span className="block">Hasta</span>
          <select name="end" defaultValue="20:00" className={`${selectClass} tabular-nums`}>
            {TIME_OPTIONS.slice(1).map((time) => (
              <option key={time}>{time}</option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={pending} className={buttonClass}>
          Agregar franja
        </button>
      </form>

      {state.status === "error" ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
