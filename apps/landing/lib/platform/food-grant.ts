// The Reviewer Food Grant: a shop item only reviewers who have earned one can see or buy (orders-data.ts enforces it). Each of
// the owners' milestone perk rows (Review settings, Pay and perks) whose text says "food grant" earns one at its review count;
// it is still paid for in Ore. A buyer can buy as many as they have earned, less those in orders that are not cancelled.
// This file is the pure part; the counts are read in food-grant-data.ts.
import type { Perk } from "./pay-settings";
import type { ShopItem } from "./shop";

// Not in SHOP_ITEMS on purpose: that list is public (homepage, Docs, the shop before it is seeded). The seed adds this one to
// the database, and the id is what marks a row as the grant.
export const REVIEWER_GRANT: ShopItem = {
  id: "reviewer-food-grant",
  name: "Reviewer Food Grant",
  kind: "Grants",
  blurb: "A $20 food grant for reviewers, one for each review milestone reached.",
  tracks: [],
  // $20 at the internal rate of 10 Ore to $4.35. A draft price, like the rest of the catalogue.
  baseOre: 46,
  delivery: "digital",
  reviewerGrant: true,
  photo: "/loadout/sprites/ticket.png",
  width: 32,
  height: 32,
  icon: true,
};

export type FoodGrants = {
  reviews: number;
  earned: number;
  claimed: number;
  available: number;
  // The next milestone not yet reached, or null when there is none.
  next: number | null;
  // How many milestones there are. 0 when the owners have no food grant perk.
  total: number;
  // The review counts that earn one, lowest first.
  milestones: number[];
};

export function foodGrants(reviews: number, perks: readonly Perk[], claimed: number): FoodGrants {
  const milestones = perks.filter((row) => /food grant/i.test(row.perk)).map((row) => row.reviews).sort((a, b) => a - b);
  const earned = milestones.filter((at) => at <= reviews).length;
  const ahead = milestones.filter((at) => at > reviews);
  return { reviews, earned, claimed, available: Math.max(0, earned - claimed), next: ahead.length ? Math.min(...ahead) : null, total: milestones.length, milestones };
}
