// One person's Reviewer Food Grants, read from the database. Server only.
import type { Prisma } from "../generated/prisma/client";
import { db } from "./db";
import { foodGrants, REVIEWER_GRANT, type FoodGrants } from "./food-grant";
import { loadPaySettings } from "./pay-settings-data";

type Client = Prisma.TransactionClient | ReturnType<typeof db>;

// Reviews are the verdict payouts that are not cancelled, the count the Pay page shows. Inside an order transaction, call this
// after the buyer's row is locked, so two purchases cannot both spend the last grant.
export async function foodGrantStatus(personId: string, client: Client = db()): Promise<FoodGrants> {
  const reviews = await client.reviewPayout.count({ where: { reviewerId: personId, status: { not: "cancelled" } } });
  const bought = await client.shopOrderLine.aggregate({ where: { itemId: REVIEWER_GRANT.id, order: { personId, status: { not: "cancelled" } } }, _sum: { quantity: true } });
  const { perks } = await loadPaySettings(client);
  return foodGrants(reviews, perks, bought._sum.quantity ?? 0);
}
