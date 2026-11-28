import "server-only";

import { createServerSupabase } from "@/lib/supabase/server";
import type { SkillDirection, SkillLevel } from "@/lib/validation/skills";

export type SkillOption = { id: string; name: string; category: string };
export type MySkill = { skillId: string; name: string; direction: SkillDirection; level: SkillLevel | null };
export type Category = { slug: string; name: string };

type SearchRow = { id: string; name: string; category_slug: string };
type MySkillRow = { skill_id: string; direction: SkillDirection; level: SkillLevel | null; skills: { name: string } | null };

export async function searchSkills(query: string): Promise<SkillOption[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("search_skills", { p_query: query, p_limit: 8 });
  if (error) {
    console.error("[habilidades] search_skills:", error.message);
    return [];
  }
  return ((data as SearchRow[] | null) ?? []).map((row) => ({ id: row.id, name: row.name, category: row.category_slug }));
}

export async function listMySkills(userId: string): Promise<MySkill[]> {
  const supabase = await createServerSupabase();
  const { data } = await supabase
    .from("user_skills")
    .select("skill_id, direction, level, skills(name)")
    .eq("user_id", userId)
    .order("created_at")
    .returns<MySkillRow[]>();
  return (data ?? []).map((row) => ({
    skillId: row.skill_id,
    name: row.skills?.name ?? "",
    direction: row.direction,
    level: row.level,
  }));
}

export async function listCategories(): Promise<Category[]> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.from("skill_categories").select("slug, name").order("sort_order");
  return data ?? [];
}

export async function addMySkill(
  userId: string,
  skillId: string,
  direction: SkillDirection,
  level?: SkillLevel,
): Promise<{ ok: boolean; message?: string }> {
  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from("user_skills")
    .upsert({ user_id: userId, skill_id: skillId, direction, level: level ?? null }, { onConflict: "user_id,skill_id,direction" });
  if (error) {
    console.error("[habilidades] add:", error.message);
    return { ok: false, message: "No pudimos agregar la habilidad. Probá de nuevo." };
  }
  return { ok: true };
}

export async function removeMySkill(userId: string, skillId: string, direction: SkillDirection): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase
    .from("user_skills")
    .delete()
    .eq("user_id", userId)
    .eq("skill_id", skillId)
    .eq("direction", direction);
  if (error) console.error("[habilidades] remove:", error.message);
}

/** Crea una habilidad nueva, o devuelve la existente si ya hay una equivalente. */
export async function createSkill(name: string, categorySlug: string): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("create_skill", { p_name: name, p_category_slug: categorySlug });
  if (error || typeof data !== "string") {
    console.error("[habilidades] create_skill:", error?.message);
    const message = error?.message.includes("rate_limited")
      ? "Ya propusiste muchas habilidades hoy. Probá mañana."
      : "No pudimos crear la habilidad. Probá de nuevo.";
    return { ok: false, message };
  }
  return { ok: true, id: data };
}
