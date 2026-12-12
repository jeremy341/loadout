// Computes Track XP from a published per-hour fact; it does not infer a level threshold.
import { approvedTenths, type QuantityResult } from "./ore";
export function calculateXp(input: { hours: number; rate: number | null }): QuantityResult {
  return input.rate === null
    ? { value: null, status: "unavailable" }
    : { value: Math.floor((approvedTenths(input.hours) * input.rate) / 10), status: "available" };
}
