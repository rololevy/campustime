import * as z from "zod";

export const SKILL_DIRECTIONS = ["teach", "learn"] as const;
export const SKILL_LEVELS = ["basico", "intermedio", "avanzado"] as const;
export type SkillDirection = (typeof SKILL_DIRECTIONS)[number];
export type SkillLevel = (typeof SKILL_LEVELS)[number];

export const LEVEL_LABELS: Record<SkillLevel, string> = {
  basico: "Básico",
  intermedio: "Intermedio",
  avanzado: "Avanzado",
};

export const addSkillSchema = z.object({
  skillId: z.uuid({ error: "Elegí una habilidad de la lista." }),
  direction: z.enum(SKILL_DIRECTIONS),
  level: z
    .enum(SKILL_LEVELS)
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export const newSkillSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: "Usá al menos 2 caracteres." })
    .max(80, { error: "Usá como máximo 80 caracteres." }),
  categorySlug: z.string().min(1, { error: "Elegí una categoría." }),
});

export const searchQuerySchema = z.string().trim().min(2).max(80);
