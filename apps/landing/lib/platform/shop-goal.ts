// The builder's goal in the Shop: the first saved item and how far the confirmed Ore gets. Server only (uses the database). Read only.
// The pure rule, how far the Ore gets, is tested in shop-goal.test.ts.
import { lockFor, priceFor, type TrackHours } from "./shop";
import { shopItemFromDb } from "./shop-data";

// How far a balance gets towards a price: a whole percentage, rounded down, and the Ore still missing.
export function towards(ore: number, price: number): { percent: number; left: number } {
  if (price <= 0) return { percent: 100, left: 0 };
  return { percent: Math.min(100, Math.max(0, Math.floor((ore / price) * 100))), left: Math.max(0, price - ore) };
}

// The first saved item that is still in the shop, at this builder's price.
export async function savedGoal(saved: readonly string[], approved: TrackHours, sale: number, confirmed: number) {
  for (const id of saved) {
    const item = await shopItemFromDb(id);
    if (!item) continue;
    const price = priceFor(item, approved, sale);
    return { item, price, lock: lockFor(item, approved), ...towards(confirmed, price.final) };
  }
  return null;
}
