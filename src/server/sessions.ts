import "server-only";

import { sessionErrorMessage, type SessionItem, type SessionStatus } from "@/lib/sessions";
import { createServerSupabase } from "@/lib/supabase/server";

type SessionRow = {
  id: string;
  status: SessionStatus;
  teacher_id: string;
  learner_id: string;
  starts_at: string;
  duration_minutes: number;
  note: string | null;
  meeting_url: string | null;
  paid: boolean;
  teacher_confirmed_at: string | null;
  completed_at: string | null;
  cancelled_by: string | null;
  disputed_by: string | null;
  dispute_reason: string | null;
  skills: { name: string } | null;
  teacher: { display_name: string } | null;
  learner: { display_name: string } | null;
};

export const SESSION_SELECT =
  "id, status, teacher_id, learner_id, starts_at, duration_minutes, note, meeting_url, paid, teacher_confirmed_at, completed_at, cancelled_by, disputed_by, dispute_reason, skills(name), teacher:profiles!sessions_teacher_id_fkey(display_name), learner:profiles!sessions_learner_id_fkey(display_name)";

const UNKNOWN_PERSON = "Una persona que ya no está en CampusTime";

export function toSessionItem(row: SessionRow, userId: string): SessionItem {
  const role = row.teacher_id === userId ? "teacher" : "learner";
  const other = role === "teacher" ? row.learner : row.teacher;
  return {
    id: row.id,
    status: row.status,
    role,
    otherId: role === "teacher" ? row.learner_id : row.teacher_id,
    otherName: other ? other.display_name.trim() || "Persona sin nombre" : UNKNOWN_PERSON,
    skillName: row.skills?.name ?? "una habilidad",
    startsAt: row.starts_at,
    durationMinutes: row.duration_minutes,
    note: row.note,
    meetingUrl: row.meeting_url,
    paid: row.paid,
    teacherConfirmedAt: row.teacher_confirmed_at,
    completedAt: row.completed_at,
    cancelledByMe: row.cancelled_by === userId,
    disputedByMe: row.disputed_by === userId,
    disputeReason: row.dispute_reason,
  };
}

/** Sesiones donde la persona enseña o aprende (RLS ya limita a las propias). */
export async function listMySessions(userId: string, limit = 100): Promise<SessionItem[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("sessions").select(SESSION_SELECT).order("starts_at", { ascending: false }).limit(limit);
  if (error) console.error("[sesiones] list:", error.message);
  return ((data as unknown as SessionRow[] | null) ?? []).map((row) => toSessionItem(row, userId));
}

type Result<T = undefined> = { ok: true; value: T } | { ok: false; message: string };

async function call<T>(fn: string, args: Record<string, unknown>): Promise<Result<T>> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(`[sesiones] ${fn}:`, error.message);
    return { ok: false, message: sessionErrorMessage(error.message) };
  }
  return { ok: true, value: data as T };
}

export function requestSession(input: { teacherId: string; skillId: string; startsAt: string; duration: number; note: string }) {
  return call<string>("request_session", {
    p_teacher_id: input.teacherId,
    p_skill_id: input.skillId,
    p_starts_at: input.startsAt,
    p_duration_minutes: input.duration,
    p_note: input.note || null,
  });
}

export function respondSession(sessionId: string, accept: boolean, meetingUrl?: string) {
  return call("respond_session", { p_session_id: sessionId, p_accept: accept, p_meeting_url: meetingUrl ?? null });
}

export function cancelSession(sessionId: string) {
  return call("cancel_session", { p_session_id: sessionId });
}

export function confirmSession(sessionId: string) {
  return call<"completed" | "waiting_for_learner">("confirm_session", { p_session_id: sessionId });
}

export function openDispute(sessionId: string, reason: string) {
  return call("open_dispute", { p_session_id: sessionId, p_reason: reason });
}
