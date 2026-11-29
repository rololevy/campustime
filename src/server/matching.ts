import "server-only";

import type { TeacherMatch } from "@/lib/matching";
import { createServerSupabase } from "@/lib/supabase/server";
import type { SkillLevel } from "@/lib/validation/skills";
import type { MemberRole } from "@/lib/validation/waitlist";

type MatchRow = {
  user_id: string;
  display_name: string;
  role_type: MemberRole | null;
  institution: string | null;
  campus: string | null;
  skills: { id: string; name: string; level: SkillLevel | null }[];
  reciprocal: string[];
  same_campus: boolean;
  same_institution: boolean;
  has_availability: boolean;
  sessions_given: number;
  rating: string | number | null;
  reviews: number | null;
  score: number;
};

export type FindResult = { ok: true; matches: TeacherMatch[] } | { ok: false; reason: "not_accredited" | "error" };

/** Quién enseña `skillId`; sin habilidad, sugerencias para lo que la persona quiere aprender. */
export async function findTeachers(skillId: string | null): Promise<FindResult> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("find_teachers", { p_skill_id: skillId, p_limit: 30 });
  if (error) {
    if (error.message.includes("not_accredited")) return { ok: false, reason: "not_accredited" };
    console.error("[match] find_teachers:", error.message);
    return { ok: false, reason: "error" };
  }
  return {
    ok: true,
    matches: ((data as MatchRow[] | null) ?? []).map((row) => ({
      userId: row.user_id,
      displayName: row.display_name,
      roleType: row.role_type,
      institution: row.institution,
      campus: row.campus,
      skills: row.skills,
      reciprocal: row.reciprocal,
      sameCampus: row.same_campus,
      sameInstitution: row.same_institution,
      hasAvailability: row.has_availability,
      sessionsGiven: row.sessions_given,
      rating: row.rating === null ? null : Number(row.rating),
      reviews: row.reviews ?? 0,
      score: row.score,
    })),
  };
}

export type Member = {
  id: string;
  displayName: string;
  bio: string;
  roleType: MemberRole | null;
  institution: string | null;
  campus: string | null;
  teaches: { id: string; name: string; level: SkillLevel | null; description: string | null }[];
  learns: { id: string; name: string }[];
  availability: { weekday: number; start: string; end: string }[];
  sessionsGiven: number;
  rating: number | null;
  reviews: number;
  blockedByMe: boolean;
};

type MemberJson = Omit<Member, "displayName" | "roleType" | "sessionsGiven" | "rating" | "reviews" | "blockedByMe"> & {
  blocked_by_me: boolean | null;
  rating: number | null;
  reviews: number | null;
  display_name: string;
  role_type: MemberRole | null;
  sessions_given: number;
};

export type MemberResult = { ok: true; member: Member } | { ok: false; reason: "not_accredited" | "not_found" | "error" };

export async function getMember(userId: string): Promise<MemberResult> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("get_member", { p_user_id: userId });
  if (error) {
    if (error.message.includes("not_accredited")) return { ok: false, reason: "not_accredited" };
    console.error("[match] get_member:", error.message);
    return { ok: false, reason: "error" };
  }
  const row = data as MemberJson | null;
  if (!row) return { ok: false, reason: "not_found" };
  return {
    ok: true,
    member: {
      id: row.id,
      displayName: row.display_name,
      bio: row.bio,
      roleType: row.role_type,
      institution: row.institution,
      campus: row.campus,
      teaches: row.teaches,
      learns: row.learns,
      availability: row.availability,
      sessionsGiven: row.sessions_given,
      rating: row.rating === null ? null : Number(row.rating),
      reviews: row.reviews ?? 0,
      blockedByMe: Boolean(row.blocked_by_me),
    },
  };
}

/** Nombre de una habilidad del catálogo (para el título de la búsqueda). */
export async function getSkillName(skillId: string): Promise<string | null> {
  const supabase = await createServerSupabase();
  const { data } = await supabase.from("skills").select("name").eq("id", skillId).maybeSingle<{ name: string }>();
  return data?.name ?? null;
}
