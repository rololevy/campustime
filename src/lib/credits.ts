const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

/** 1 crédito = 60 minutos. 90 → "1,5 créditos". */
export function formatCredits(minutes: number): string {
  const credits = Math.abs(minutes) / 60;
  return `${number.format(credits)} ${credits === 1 ? "crédito" : "créditos"}`;
}

export const MOVEMENT_LABELS: Record<string, { in: string; out: string }> = {
  welcome_bonus: { in: "Bono de bienvenida", out: "Bono de bienvenida" },
  session_payment: { in: "Sesión que diste", out: "Sesión que recibiste" },
  donation: { in: "Donación recibida", out: "Donación enviada" },
  adjustment: { in: "Ajuste de moderación", out: "Ajuste de moderación" },
  account_closure: { in: "Cierre de cuenta", out: "Cierre de cuenta" },
};

export function movementLabel(kind: string, incoming: boolean): string {
  const labels = MOVEMENT_LABELS[kind];
  if (!labels) return "Movimiento";
  return incoming ? labels.in : labels.out;
}
