"use server";

import { refresh } from "next/cache";

import { addSkillSchema, newSkillSchema, searchQuerySchema, SKILL_DIRECTIONS } from "@/lib/validation/skills";
import { getSessionUserId } from "@/server/auth";
import { addMySkill, createSkill, removeMySkill, searchSkills, type SkillOption } from "@/server/skills";

import type { ActionState } from "./actions";

export async function findSkills(query: string): Promise<SkillOption[]> {
  if (!(await getSessionUserId())) return [];
  const parsed = searchQuerySchema.safeParse(query);
  return parsed.success ? searchSkills(parsed.data) : [];
}

export async function addSkill(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return { status: "error", message: "Tu sesión venció. Volvé a ingresar." };

  const parsed = addSkillSchema.safeParse({
    skillId: formData.get("skillId"),
    direction: formData.get("direction"),
    level: formData.get("level") ?? "",
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  const result = await addMySkill(userId, parsed.data.skillId, parsed.data.direction, parsed.data.level);
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  return { status: "success" };
}

export async function proposeSkill(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await getSessionUserId();
  if (!userId) return { status: "error", message: "Tu sesión venció. Volvé a ingresar." };

  const parsed = newSkillSchema.safeParse({ name: formData.get("name"), categorySlug: formData.get("categorySlug") });
  const direction = addSkillSchema.shape.direction.safeParse(formData.get("direction"));
  const level = addSkillSchema.shape.level.safeParse(formData.get("level") ?? "");
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };
  if (!direction.success) return { status: "error", message: "Dirección inválida." };
  if (!level.success) return { status: "error", message: "Nivel inválido." };

  const created = await createSkill(parsed.data.name, parsed.data.categorySlug);
  if (!created.ok) return { status: "error", message: created.message };

  const result = await addMySkill(userId, created.id, direction.data, direction.data === "teach" ? level.data : undefined);
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  return { status: "success" };
}

export async function removeSkill(formData: FormData): Promise<void> {
  const userId = await getSessionUserId();
  if (!userId) return;
  const skillId = formData.get("skillId");
  const direction = formData.get("direction");
  if (typeof skillId !== "string" || !SKILL_DIRECTIONS.includes(direction as (typeof SKILL_DIRECTIONS)[number])) return;
  await removeMySkill(userId, skillId, direction as (typeof SKILL_DIRECTIONS)[number]);
  refresh();
}
