// Computes base Ore from a published per-hour fact.
export type QuantityResult = { value: number | null; status: "available" | "unavailable" };
export function calculateOre(input: { hours: number; rate: number | null; eraBonusPercent?: number | null; eraEligible?: boolean }): QuantityResult {
  if (input.rate === null) return { value: null, status: "unavailable" };
  if (input.eraEligible && input.eraBonusPercent == null) return { value: null, status: "unavailable" };
  const base = input.hours * input.rate;
  const bonus = input.eraEligible ? base * (input.eraBonusPercent ?? 0) / 100 : 0;
  return { value: base + bonus, status: "available" };
}
