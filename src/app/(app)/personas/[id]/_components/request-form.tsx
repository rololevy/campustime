"use client";

import { useActionState, useId, useMemo, useState } from "react";

import { formatCredits } from "@/lib/credits";
import { bookableDays, DURATIONS, formatDay, formatDuration, type WeeklySlot } from "@/lib/scheduling";

import type { ActionState } from "../../../inicio/actions";
import { requestSessionAction } from "../../../sesiones/actions";

const idle: ActionState = { status: "idle" };
const fieldClass =
  "block w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground shadow-xs placeholder:text-muted/70 focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40";
const buttonClass =
  "inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60";

type Props = {
  teacherId: string;
  teacherName: string;
  skills: { id: string; name: string }[];
  availability: WeeklySlot[];
  /** Hora del servidor, para que el cálculo dé lo mismo al renderizar y al hidratar. */
  nowMs: number;
  /** Minutos disponibles; null si la persona no tiene cuenta de créditos. */
  availableMinutes: number | null;
  defaultSkillId?: string;
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function RequestForm({ teacherId, teacherName, skills, availability, nowMs, availableMinutes, defaultSkillId }: Props) {
  const [state, action, pending] = useActionState(requestSessionAction, idle);
  const [skillId, setSkillId] = useState(skills.some((s) => s.id === defaultSkillId) ? (defaultSkillId as string) : (skills[0]?.id ?? ""));
  const [duration, setDuration] = useState<number>(60);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const ids = { skill: useId(), duration: useId(), date: useId(), time: useId(), note: useId() };

  const days = useMemo(() => bookableDays(availability, new Date(nowMs), duration), [availability, nowMs, duration]);
  const selectedDay = days.find((d) => d.date === date) ?? days[0];
  const times = selectedDay?.times ?? [];
  const selectedTime = times.includes(time) ? time : (times[0] ?? "");
  const enough = availableMinutes !== null && availableMinutes >= duration;

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="teacherId" value={teacherId} />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={ids.skill} className="block text-sm font-medium">
            Qué querés aprender
          </label>
          <select id={ids.skill} name="skillId" value={skillId} onChange={(e) => setSkillId(e.target.value)} className={fieldClass}>
            {skills.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={ids.duration} className="block text-sm font-medium">
            Duración
          </label>
          <select
            id={ids.duration}
            name="duration"
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
            className={fieldClass}
          >
            {DURATIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {formatDuration(minutes)} · {formatCredits(minutes)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {days.length === 0 ? (
        <p className="rounded-xl bg-surface px-4 py-3 text-sm text-muted">
          {teacherName} no tiene horarios libres de {formatDuration(duration)} en las próximas 3 semanas. Probá con una duración
          más corta.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor={ids.date} className="block text-sm font-medium">
              Día
            </label>
            <select
              id={ids.date}
              name="date"
              value={selectedDay?.date}
              onChange={(e) => setDate(e.target.value)}
              className={fieldClass}
            >
              {days.map((day) => (
                <option key={day.date} value={day.date}>
                  {capitalize(formatDay(day.date))}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor={ids.time} className="block text-sm font-medium">
              Horario (hora de Argentina)
            </label>
            <select id={ids.time} name="time" value={selectedTime} onChange={(e) => setTime(e.target.value)} className={`${fieldClass} tabular-nums`}>
              {times.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor={ids.note} className="block text-sm font-medium">
          Mensaje <span className="font-normal text-muted">(opcional)</span>
        </label>
        <textarea
          id={ids.note}
          name="note"
          rows={3}
          maxLength={500}
          placeholder="¿Qué te gustaría ver? Por ejemplo: ejercicios de la guía 3 para el parcial."
          className={fieldClass}
        />
      </div>

      <p className="text-sm text-muted">
        Cuesta <strong className="text-foreground">{formatCredits(duration)}</strong>
        {availableMinutes !== null ? <> y tenés {formatCredits(availableMinutes)} disponibles</> : null}. Se reservan ahora y
        se pagan recién cuando confirmás que la clase se dio.
      </p>
      {availableMinutes !== null && !enough ? (
        <p className="text-sm font-medium text-danger">No te alcanzan los créditos para esta duración. Probá con una más corta.</p>
      ) : null}

      <button type="submit" disabled={pending || !enough || days.length === 0} className={buttonClass}>
        {pending ? "Enviando…" : "Pedir la clase"}
      </button>
      {state.status === "error" ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
