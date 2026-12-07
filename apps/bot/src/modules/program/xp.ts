// Computes Track XP from a published per-hour fact; it does not infer a level threshold.
import type { QuantityResult } from "./ore";
export function calculateXp(input: { hours: number; rate: number | null }): QuantityResult {
  return input.rate === null ? { value: null, status: "unavailable" } : { value: input.hours * input.rate, status: "available" };
}
