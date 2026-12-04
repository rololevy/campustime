/** Números que devuelve `admin_beta_metrics()`. */
export type BetaMetrics = {
  accredited: number;
  activated: number;
  cohort_30d: number;
  cohort_30d_with_class: number;
  requests_closed: number;
  requests_completed: number;
  requests_answerable: number;
  requests_answered_24h: number;
  median_response_hours: number | string | null;
  weekly: {
    week_start: string;
    accredited: number;
    requested: number;
    completed: number;
    minutes_taught: number;
    messages: number;
  }[];
  by_institution: { name: string; accredited: number; activated: number; teachers: number; completed: number }[];
};

export type GoalStatus = "met" | "behind" | "no_data";

export type Goal = {
  key: string;
  title: string;
  /** Valor principal, ya formateado. */
  value: string;
  /** De dónde sale el valor ("12 de 20 personas"). */
  detail: string;
  target: string;
  status: GoalStatus;
};

/** Con menos casos que esto, el porcentaje todavía no dice nada. */
export const MIN_SAMPLE = 5;

/** "65%" (sin depender del formato de porcentaje de cada versión de ICU). */
const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;
const hoursFormat = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

function ratioGoal(
  key: string,
  title: string,
  numerator: number,
  denominator: number,
  target: number,
  unit: string,
  emptyDetail: string,
): Goal {
  const targetText = `Meta: ${percent(target)} o más`;
  if (denominator === 0) return { key, title, value: "—", detail: emptyDetail, target: targetText, status: "no_data" };
  const ratio = numerator / denominator;
  return {
    key,
    title,
    value: percent(ratio),
    detail: `${numerator} de ${denominator} ${unit}`,
    target: targetText,
    status: denominator < MIN_SAMPLE ? "no_data" : ratio >= target ? "met" : "behind",
  };
}

/** Los cuatro objetivos de la beta (plan, sección 13). */
export function betaGoals(m: BetaMetrics): Goal[] {
  const median = m.median_response_hours === null ? null : Number(m.median_response_hours);
  const answered = m.requests_answerable;
  return [
    ratioGoal(
      "activacion",
      "Activación",
      m.activated,
      m.accredited,
      0.6,
      m.accredited === 1 ? "persona acreditada publicó una habilidad" : "personas acreditadas publicaron una habilidad",
      "Todavía no hay personas acreditadas.",
    ),
    ratioGoal(
      "primera-clase",
      "Una clase en los primeros 30 días",
      m.cohort_30d_with_class,
      m.cohort_30d,
      0.3,
      "personas con al menos 30 días en CampusTime",
      "Todavía nadie cumplió 30 días desde que se acreditó.",
    ),
    ratioGoal(
      "pedidos-completados",
      "Pedidos que terminan en clase",
      m.requests_completed,
      m.requests_closed,
      0.5,
      m.requests_closed === 1 ? "pedido cerrado" : "pedidos cerrados",
      "Todavía no hay pedidos cerrados.",
    ),
    {
      key: "primera-respuesta",
      title: "Primera respuesta",
      value: median === null ? "—" : `${hoursFormat.format(median)} h`,
      detail:
        answered === 0
          ? "Todavía no hay pedidos para medir."
          : `Mediana. ${m.requests_answered_24h} de ${answered} ${answered === 1 ? "pedido respondido" : "pedidos respondidos"} en menos de 24 h.`,
      target: "Meta: menos de 24 h",
      status: median === null || answered < MIN_SAMPLE ? "no_data" : median < 24 ? "met" : "behind",
    },
  ];
}

/** "Semana del 7/12" a partir del lunes en formato YYYY-MM-DD. */
export function weekLabel(weekStart: string): string {
  const [, month, day] = weekStart.split("-").map(Number);
  return `${day}/${month}`;
}
