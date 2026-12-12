// Computes base Ore from a published per-hour fact.
export type QuantityResult = { value: number | null; status: "available" | "unavailable" };

// Match the platform: round hours to whole minutes, then to tenths of an hour.
export function approvedTenths(hours: number): number {
  if (!Number.isFinite(hours) || hours <= 0) return 0;
  return Math.round(Math.round(hours * 60) / 6);
}

export function calculateOre(input: { hours: number; rate: number | null; eraBonusPercent?: number | null; eraEligible?: boolean }): QuantityResult {
  if (input.rate === null) return { value: null, status: "unavailable" };
  if (input.eraEligible && input.eraBonusPercent == null) return { value: null, status: "unavailable" };
  const tenths = approvedTenths(input.hours);
  const base = Math.max(0, Math.ceil((tenths * input.rate) / 10 - 1e-9));
  const bonus = input.eraEligible ? base * (input.eraBonusPercent ?? 0) / 100 : 0;
  return { value: base + bonus, status: "available" };
}
