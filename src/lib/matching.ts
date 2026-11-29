import { LEVEL_LABELS, type SkillLevel } from "./validation/skills";
import { ROLE_LABELS, type MemberRole } from "./validation/waitlist";

export type TeacherMatch = {
  userId: string;
  displayName: string;
  roleType: MemberRole | null;
  institution: string | null;
  campus: string | null;
  skills: { id: string; name: string; level: SkillLevel | null }[];
  reciprocal: string[];
  sameCampus: boolean;
  sameInstitution: boolean;
  hasAvailability: boolean;
  sessionsGiven: number;
  rating: number | null;
  reviews: number;
  score: number;
};

export type Reason = { text: string; tone: "positive" | "neutral" | "warning" };

/** Motivos visibles de por qué sugerimos a alguien. */
export function matchReasons(match: Pick<TeacherMatch, "sameCampus" | "sameInstitution" | "reciprocal" | "hasAvailability" | "sessionsGiven">): Reason[] {
  const reasons: Reason[] = [];
  if (match.sameCampus) reasons.push({ text: "Misma sede que vos", tone: "positive" });
  else if (match.sameInstitution) reasons.push({ text: "Misma universidad que vos", tone: "positive" });
  if (match.reciprocal.length > 0) {
    reasons.push({ text: `Quiere aprender ${joinList(match.reciprocal)}, que vos enseñás`, tone: "positive" });
  }
  if (match.sessionsGiven > 0) {
    reasons.push({ text: `Dio ${match.sessionsGiven} ${match.sessionsGiven === 1 ? "clase" : "clases"}`, tone: "neutral" });
  }
  reasons.push(
    match.hasAvailability
      ? { text: "Tiene horarios cargados", tone: "neutral" }
      : { text: "Todavía no cargó horarios", tone: "warning" },
  );
  return reasons;
}

/** ["a", "b", "c"] → "a, b y c" */
export function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`;
}

/** "Estudiante · UTN · FRGP" */
export function memberSubtitle(member: { roleType: MemberRole | null; institution: string | null; campus: string | null }): string {
  return [member.roleType ? ROLE_LABELS[member.roleType] : null, member.institution, member.campus].filter(Boolean).join(" · ");
}

export function skillLabel(skill: { name: string; level: SkillLevel | null }): string {
  return skill.level ? `${skill.name} · ${LEVEL_LABELS[skill.level]}` : skill.name;
}

export function displayNameOrFallback(name: string): string {
  return name.trim() || "Persona sin nombre";
}
