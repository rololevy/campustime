import type { Metadata } from "next";
import { Suspense } from "react";

import { formatCredits } from "@/lib/credits";
import { formatSessionWhen } from "@/lib/scheduling";
import { listDisputes, requireStaff } from "@/server/admin";

import { DisputeDecision } from "../_components/decision-forms";

export const metadata: Metadata = { title: "Disputas" };

export default function DisputesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Disputas</h1>
        <p className="mt-1 text-sm text-muted">
          Clases en las que alguien avisó un problema. Los créditos quedan reservados hasta que decidas. Al resolver, les avisamos a las dos personas por mail.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Disputes />
      </Suspense>
    </div>
  );
}

async function Disputes() {
  await requireStaff("/admin/disputas");
  const disputes = await listDisputes();
  if (disputes.length === 0) return <p className="rounded-2xl border border-dashed border-border p-6 text-muted">No hay disputas abiertas.</p>;

  return (
    <ul className="space-y-4">
      {disputes.map((d) => (
        <li key={d.session_id} className="space-y-3 rounded-2xl border border-border p-5">
          <div>
            <h2 className="font-semibold">
              {d.skill_name}: {d.teacher_name || "?"} enseñaba a {d.learner_name || "?"}
            </h2>
            <p className="text-sm text-muted first-letter:uppercase">
              {formatSessionWhen(d.starts_at, d.duration_minutes)} · {formatCredits(d.duration_minutes)}
            </p>
          </div>
          <p className="text-sm">
            <span className="text-muted">Avisó el problema {d.disputed_by_teacher ? "quien enseñaba" : "quien aprendía"}:</span> “{d.dispute_reason}”
          </p>
          <p className="text-xs text-muted">
            {d.teacher_confirmed ? "Quien enseñaba había confirmado que la clase se dio." : "Nadie había confirmado la clase."}
          </p>
          <DisputeDecision sessionId={d.session_id} teacherName={d.teacher_name || "quien enseñó"} learnerName={d.learner_name || "quien aprendió"} />
        </li>
      ))}
    </ul>
  );
}
