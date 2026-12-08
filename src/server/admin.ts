import "server-only";

import { notFound, redirect } from "next/navigation";

import { adminErrorMessage, type StaffRole } from "@/lib/admin";
import type { BetaMetrics } from "@/lib/beta-metrics";
import type { FeedbackKind, FeedbackStatus } from "@/lib/feedback";
import type { ReportContext, ReportReason } from "@/lib/moderation";
import { createServerSupabase } from "@/lib/supabase/server";

import { requireMember } from "./auth";
import { getSessionAal } from "./mfa";

/** Rol del equipo de quien está logueado, o null. */
export async function getMyStaffRole(): Promise<StaffRole | null> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("my_staff_role");
  if (error) console.error("[admin] my_staff_role:", error.message);
  return (data as StaffRole | null) ?? null;
}

/**
 * Rol del equipo sin exigir el segundo paso (para la página de seguridad):
 * sin sesión, al login; sin rol, 404 para no revelar que el panel existe.
 */
export async function requireStaffRole(path: string, adminOnly = false): Promise<{ userId: string; role: StaffRole }> {
  const user = await requireMember(path);
  const role = await getMyStaffRole();
  if (!role || (adminOnly && role !== "admin")) notFound();
  return { userId: user.id, role };
}

/** Para las páginas de /admin: rol del equipo y segundo paso verificado (aal2) en esta sesión. */
export async function requireStaff(path: string, adminOnly = false): Promise<{ userId: string; role: StaffRole }> {
  const staff = await requireStaffRole(path, adminOnly);
  if ((await getSessionAal()) !== "aal2") redirect(`/admin/seguridad?next=${encodeURIComponent(path)}`);
  return staff;
}

type Result<T = undefined> = { ok: true; value: T } | { ok: false; message: string };

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<Result<T>> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    console.error(`[admin] ${fn}:`, error.message);
    return { ok: false, message: adminErrorMessage(error.message) };
  }
  return { ok: true, value: data as T };
}

async function list<T>(fn: string, args?: Record<string, unknown>): Promise<T[]> {
  const result = await rpc<T[]>(fn, args);
  return result.ok ? (result.value ?? []) : [];
}

// --- Métricas -----------------------------------------------------------------

export type Overview = Record<
  | "people"
  | "accredited"
  | "suspended"
  | "waitlist"
  | "teachers"
  | "sessions_open"
  | "sessions_completed"
  | "sessions_completed_30d"
  | "hours_taught"
  | "disputes_open"
  | "reports_open"
  | "domains_pending"
  | "documents_pending"
  | "feedback_new"
  | "messages_7d"
  | "credits_in_users"
  | "community_fund",
  number
>;

export async function getOverview(): Promise<Overview | null> {
  const result = await rpc<Overview>("admin_overview");
  return result.ok ? result.value : null;
}

export async function getBetaMetrics(): Promise<BetaMetrics | null> {
  const result = await rpc<BetaMetrics>("admin_beta_metrics");
  return result.ok ? result.value : null;
}

// --- Lista de espera --------------------------------------------------------------

export type WaitlistSummary = {
  total: number;
  invited: number;
  members: number;
  pending: number;
  daily_limit: number;
  remaining_today: number;
  by_university: { institution_id: string | null; university: string; total: number; pending: number; invited: number; members: number }[];
};

export async function getWaitlistSummary(): Promise<WaitlistSummary | null> {
  const result = await rpc<WaitlistSummary>("admin_waitlist_summary");
  return result.ok ? result.value : null;
}

export type WaitlistInvite = { id: string; email: string; wants_to_teach: string | null; wants_to_learn: string | null };

export const claimWaitlistInvites = (limit: number, institutionId?: string) =>
  rpc<WaitlistInvite[]>("admin_claim_waitlist_invites", { p_limit: limit, p_institution_id: institutionId ?? null });

export const releaseWaitlistInvites = (ids: string[]) => rpc<number>("admin_release_waitlist_invites", { p_ids: ids });

// --- Comentarios --------------------------------------------------------------------

export type AdminFeedback = {
  id: string;
  created_at: string;
  kind: FeedbackKind;
  body: string;
  page: string | null;
  status: FeedbackStatus;
  reply: string | null;
  replied_at: string | null;
  user_id: string | null;
  display_name: string;
  replier_name: string | null;
};

export const listFeedback = (status: FeedbackStatus) => list<AdminFeedback>("admin_list_feedback", { p_status: status, p_limit: 200 });

/** Cambia el estado y opcionalmente responde; devuelve a quién avisar por mail. */
export const updateFeedback = (id: string, status: FeedbackStatus, reply: string) =>
  rpc<{ notify: string | null; body: string }>("admin_update_feedback", { p_id: id, p_status: status, p_reply: reply || null });

// --- Uso del plan gratuito ------------------------------------------------------

export type Usage = {
  database_bytes: number;
  storage_bytes: number | null;
  active_30d: number | null;
  sign_ins_24h: number | null;
  largest_tables: { name: string; bytes: number }[];
};

export async function getUsage(): Promise<Usage | null> {
  const result = await rpc<Usage>("admin_usage");
  return result.ok ? result.value : null;
}

// --- Créditos ------------------------------------------------------------------------

export type FoundPerson = {
  user_id: string;
  display_name: string;
  institutions: string | null;
  balance_minutes: number;
  held_minutes: number;
  created_at: string;
};

export const findPeople = (query: string) => list<FoundPerson>("admin_find_people", { p_query: query });

export type CreditAccount = {
  user_id: string;
  display_name: string;
  suspended: boolean;
  balance_minutes: number;
  held_minutes: number;
  movements: { kind: string; minutes: number; memo: string | null; created_at: string; incoming: boolean }[];
};

export async function getCreditAccount(userId: string): Promise<CreditAccount | null> {
  const result = await rpc<CreditAccount | null>("admin_credit_account", { p_user_id: userId });
  return result.ok ? result.value : null;
}

export const adjustCredits = (userId: string, minutes: number, reason: string) =>
  rpc<{ balance_minutes: number; held_minutes: number }>("admin_adjust_credits", { p_user_id: userId, p_minutes: minutes, p_reason: reason });

// --- Reportes y suspensiones ------------------------------------------------------

export type ReportStatus = "open" | "resolved" | "dismissed";

export type AdminReport = {
  id: string;
  created_at: string;
  context: ReportContext | "session";
  reason: ReportReason;
  details: string | null;
  content_snapshot: string | null;
  status: ReportStatus;
  resolution_note: string | null;
  resolved_at: string | null;
  reporter_id: string | null;
  reporter_name: string;
  reported_id: string | null;
  reported_name: string;
  reported_suspended: boolean;
  reports_against: number;
};

export const listReports = (status: ReportStatus) => list<AdminReport>("admin_list_reports", { p_status: status, p_limit: 100 });

export const resolveReport = (reportId: string, status: "resolved" | "dismissed", note: string, suspend: boolean) =>
  rpc("admin_resolve_report", { p_report_id: reportId, p_status: status, p_note: note || null, p_suspend: suspend });

export type SuspendedPerson = { user_id: string; display_name: string; suspended_at: string };
export const listSuspended = () => list<SuspendedPerson>("admin_list_suspended");

export const setSuspended = (userId: string, suspended: boolean, note: string) =>
  rpc("admin_set_suspended", { p_user_id: userId, p_suspended: suspended, p_note: note || null });

// --- Disputas -----------------------------------------------------------------------

export type AdminDispute = {
  session_id: string;
  skill_name: string;
  starts_at: string;
  duration_minutes: number;
  teacher_id: string;
  teacher_name: string;
  learner_id: string;
  learner_name: string;
  teacher_confirmed: boolean;
  disputed_at: string;
  disputed_by_teacher: boolean;
  dispute_reason: string | null;
};

export const listDisputes = () => list<AdminDispute>("admin_list_disputes");

export const settleDispute = (sessionId: string, pay: boolean, note: string) =>
  rpc("admin_settle_dispute", { p_session_id: sessionId, p_pay: pay, p_note: note || null });

// --- Dominios -------------------------------------------------------------------------

export type DomainRequest = {
  domain: string;
  requests: number;
  university_names: string[];
  campus_names: string[];
  first_requested_at: string;
  pending_people: number;
};

export const listDomainRequests = () => list<DomainRequest>("admin_list_domain_requests");

export const approveDomain = (domain: string, institutionId: string, campusId?: string) =>
  rpc<number>("admin_approve_domain_request", { p_domain: domain, p_institution_id: institutionId, p_campus_id: campusId ?? null });

export const rejectDomain = (domain: string, note: string) => rpc("admin_reject_domain_request", { p_domain: domain, p_note: note || null });

export type InstitutionOption = { id: string; name: string; campuses: { id: string; name: string }[] };

/** Instituciones activas con sus sedes (para aprobar un dominio). */
export async function listInstitutions(): Promise<InstitutionOption[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("institutions")
    .select("id, name, short_name, campuses(id, name, short_name)")
    .order("name")
    .returns<{ id: string; name: string; short_name: string | null; campuses: { id: string; name: string; short_name: string | null }[] }[]>();
  if (error) console.error("[admin] institutions:", error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.short_name ? `${row.short_name} · ${row.name}` : row.name,
    campuses: row.campuses
      .map((c) => ({ id: c.id, name: c.short_name ? `${c.short_name} · ${c.name}` : c.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

// --- Registro -------------------------------------------------------------------------

export type AuditEntry = {
  id: number;
  created_at: string;
  actor_name: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: Record<string, unknown>;
};

export const listAudit = () => list<AuditEntry>("admin_list_audit", { p_limit: 200 });
