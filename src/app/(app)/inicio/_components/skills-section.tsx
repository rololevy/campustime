"use client";

import { useActionState, useId, useRef, useState, useTransition } from "react";

import { LEVEL_LABELS, SKILL_LEVELS, type SkillDirection } from "@/lib/validation/skills";
import type { Category, MySkill, SkillOption } from "@/server/skills";

import type { ActionState } from "../actions";
import { addSkill, findSkills, proposeSkill, removeSkill } from "../skills-actions";

const inputClass =
  "block w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground shadow-xs placeholder:text-muted/70 focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40";
const buttonClass =
  "inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-wait disabled:opacity-70";
const idle: ActionState = { status: "idle" };

const COPY: Record<SkillDirection, { title: string; empty: string; placeholder: string }> = {
  teach: {
    title: "Puedo enseñar",
    empty: "Todavía no agregaste nada. ¿Qué materia, idioma o herramienta podrías explicar?",
    placeholder: "Buscá: Análisis I, Python, inglés…",
  },
  learn: {
    title: "Quiero aprender",
    empty: "Todavía no agregaste nada. ¿En qué te vendría bien una mano?",
    placeholder: "Buscá: Física II, Excel, guitarra…",
  },
};

export function SkillsSection({ skills, categories }: { skills: MySkill[]; categories: Category[] }) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {(["teach", "learn"] as const).map((direction) => (
        <SkillColumn
          key={direction}
          direction={direction}
          skills={skills.filter((s) => s.direction === direction)}
          categories={categories}
        />
      ))}
    </div>
  );
}

function SkillColumn({ direction, skills, categories }: { direction: SkillDirection; skills: MySkill[]; categories: Category[] }) {
  const copy = COPY[direction];
  const headingId = useId();
  return (
    <div aria-labelledby={headingId} role="group">
      <h3 id={headingId} className="font-medium">
        {copy.title}
      </h3>
      {skills.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{copy.empty}</p>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2">
          {skills.map((skill) => (
            <li key={skill.skillId} className="flex items-center gap-1 rounded-full border border-border bg-surface py-1 pr-1 pl-3 text-sm">
              <span>
                {skill.name}
                {skill.level ? <span className="text-muted"> · {LEVEL_LABELS[skill.level]}</span> : null}
              </span>
              <form action={removeSkill}>
                <input type="hidden" name="skillId" value={skill.skillId} />
                <input type="hidden" name="direction" value={direction} />
                <button
                  type="submit"
                  aria-label={`Quitar ${skill.name}`}
                  className="grid size-7 place-items-center rounded-full text-muted hover:bg-surface-strong hover:text-foreground"
                >
                  ×
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <SkillPicker direction={direction} placeholder={copy.placeholder} categories={categories} />
    </div>
  );
}

function SkillPicker({ direction, placeholder, categories }: { direction: SkillDirection; placeholder: string; categories: Category[] }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SkillOption[] | null>(null);
  const [selected, setSelected] = useState<SkillOption | null>(null);
  const [searching, startSearch] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputId = useId();

  const [addState, addAction, adding] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await addSkill(previous, formData);
    if (result.status === "success") reset();
    return result;
  }, idle);
  const [proposeState, proposeAction, proposing] = useActionState(async (previous: ActionState, formData: FormData) => {
    const result = await proposeSkill(previous, formData);
    if (result.status === "success") reset();
    return result;
  }, idle);

  function reset() {
    setQuery("");
    setResults(null);
    setSelected(null);
  }

  function onQueryChange(value: string) {
    setQuery(value);
    setSelected(null);
    if (timer.current) clearTimeout(timer.current);
    if (value.trim().length < 2) {
      setResults(null);
      return;
    }
    timer.current = setTimeout(() => {
      startSearch(async () => setResults(await findSkills(value)));
    }, 300);
  }

  const error = addState.status === "error" ? addState.message : proposeState.status === "error" ? proposeState.message : undefined;

  return (
    <div className="mt-4 space-y-3">
      <label htmlFor={inputId} className="sr-only">
        Agregar a “{COPY[direction].title}”
      </label>
      <input
        id={inputId}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        maxLength={80}
        className={inputClass}
      />

      {selected ? (
        <form action={addAction} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="skillId" value={selected.id} />
          <input type="hidden" name="direction" value={direction} />
          <p className="w-full text-sm">
            Agregar <strong>{selected.name}</strong>
          </p>
          {direction === "teach" ? <LevelSelect /> : null}
          <button type="submit" disabled={adding} className={buttonClass}>
            Agregar
          </button>
          <button type="button" onClick={reset} className="text-sm font-medium text-muted hover:text-foreground">
            Cancelar
          </button>
        </form>
      ) : results ? (
        <div aria-live="polite">
          {results.length > 0 ? (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {results.map((skill) => (
                <li key={skill.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(skill)}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-surface focus-visible:bg-surface focus-visible:outline-none"
                  >
                    {skill.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <form action={proposeAction} className="mt-3 flex flex-wrap items-end gap-3 text-sm">
            <input type="hidden" name="name" value={query} />
            <input type="hidden" name="direction" value={direction} />
            <p className="w-full text-muted">
              {results.length > 0 ? "¿No es ninguna de estas?" : "No encontramos esa habilidad."} Proponé “{query.trim()}”:
            </p>
            <select name="categorySlug" required defaultValue="" aria-label="Categoría" className={`${inputClass} w-auto`}>
              <option value="" disabled>
                Categoría
              </option>
              {categories.map((category) => (
                <option key={category.slug} value={category.slug}>
                  {category.name}
                </option>
              ))}
            </select>
            {direction === "teach" ? <LevelSelect /> : null}
            <button type="submit" disabled={proposing} className={buttonClass}>
              Proponer
            </button>
          </form>
        </div>
      ) : searching ? (
        <p className="text-sm text-muted">Buscando…</p>
      ) : null}

      {error ? <p className="text-sm font-medium text-danger">{error}</p> : null}
    </div>
  );
}

function LevelSelect() {
  return (
    <select name="level" defaultValue="intermedio" aria-label="Tu nivel" className={`${inputClass} w-auto`}>
      {SKILL_LEVELS.map((level) => (
        <option key={level} value={level}>
          {LEVEL_LABELS[level]}
        </option>
      ))}
    </select>
  );
}
