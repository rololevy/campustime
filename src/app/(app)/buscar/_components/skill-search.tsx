"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";

import type { SkillOption } from "@/server/skills";

import { findSkills } from "../../inicio/skills-actions";

const inputClass =
  "block w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground shadow-xs placeholder:text-muted/70 focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/40";

/** Buscador de habilidades: al elegir una, navega a /buscar?habilidad=<id>. */
export function SkillSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SkillOption[] | null>(null);
  const [searching, startSearch] = useTransition();
  const [navigating, startNavigation] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputId = useId();

  function onQueryChange(value: string) {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    if (value.trim().length < 2) {
      setResults(null);
      return;
    }
    timer.current = setTimeout(() => {
      startSearch(async () => setResults(await findSkills(value)));
    }, 300);
  }

  function choose(skill: SkillOption) {
    setQuery("");
    setResults(null);
    startNavigation(() => router.push(`/buscar?habilidad=${skill.id}`));
  }

  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="block text-sm font-medium">
        ¿Qué querés aprender?
      </label>
      <input
        id={inputId}
        type="search"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        placeholder="Buscá: Análisis I, Python, inglés…"
        autoComplete="off"
        maxLength={80}
        className={inputClass}
      />
      <div aria-live="polite">
        {results ? (
          results.length > 0 ? (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {results.map((skill) => (
                <li key={skill.id}>
                  <button
                    type="button"
                    onClick={() => choose(skill)}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-surface focus-visible:bg-surface focus-visible:outline-none"
                  >
                    {skill.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No encontramos esa habilidad en el catálogo.</p>
          )
        ) : searching || navigating ? (
          <p className="text-sm text-muted">Buscando…</p>
        ) : null}
      </div>
    </div>
  );
}
