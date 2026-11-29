import "server-only";

import { reviewErrorMessage } from "@/lib/reviews";
import { createServerSupabase } from "@/lib/supabase/server";

export type PublicReview = {
  id: string;
  reviewerId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  revieweeRole: "teacher" | "learner";
  reviewerName: string;
  skillName: string;
};

type ReviewRow = {
  id: string;
  reviewer_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  reviewee_role: "teacher" | "learner";
  reviewer_name: string;
  skill_name: string;
};

/** Reseñas públicas sobre una persona (doble ciego resuelto en la base). */
export async function listMemberReviews(userId: string): Promise<PublicReview[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("list_member_reviews", { p_user_id: userId, p_limit: 20 });
  if (error) console.error("[reseñas] list_member_reviews:", error.message);
  return ((data as ReviewRow[] | null) ?? []).map((row) => ({
    id: row.id,
    reviewerId: row.reviewer_id,
    rating: row.rating,
    comment: row.comment,
    createdAt: row.created_at,
    revieweeRole: row.reviewee_role,
    reviewerName: row.reviewer_name.trim() || "Alguien",
    skillName: row.skill_name,
  }));
}

/** Las reseñas que escribió la persona, por sesión (RLS: solo las propias). */
export async function myRatingsBySession(): Promise<Map<string, number>> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("reviews").select("session_id, rating");
  if (error) console.error("[reseñas] mine:", error.message);
  return new Map(((data as { session_id: string; rating: number }[] | null) ?? []).map((row) => [row.session_id, row.rating]));
}

/** Califica una sesión. `published`: si la otra persona ya había calificado (se publican las dos). */
export async function submitReview(
  sessionId: string,
  rating: number,
  comment: string,
): Promise<{ ok: true; published: boolean } | { ok: false; message: string }> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc("submit_review", { p_session_id: sessionId, p_rating: rating, p_comment: comment || null });
  if (error) {
    console.error("[reseñas] submit_review:", error.message);
    return { ok: false, message: reviewErrorMessage(error.message) };
  }
  const { data } = await supabase.from("reviews").select("published_at").eq("session_id", sessionId).maybeSingle<{ published_at: string | null }>();
  return { ok: true, published: Boolean(data?.published_at) };
}
