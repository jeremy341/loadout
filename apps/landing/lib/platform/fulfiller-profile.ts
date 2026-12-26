// One fulfiller's record for the owner: what they hold, what they have shipped and what they were paid in Ore for it. No buyer
// details. Server only; the page is owner-gated.
import { customOrderShortId } from "./custom-fulfilment-data";
import { db } from "./db";
import { deskRefFor } from "./fulfilment-desk";
import { rosterRows, type RosterRow } from "./fulfilment-desk-data";

export const FULFILLER_HISTORY_MAX = 100;

export type FulfillerOrder = { key: string; ref: string; number: string; item: string; status: string; at: Date };
export type FulfillerPayout = { id: string; at: Date; reason: string; amountOre: number };

export type FulfillerProfile = {
  personId: string;
  name: string;
  handle: string | null;
  // Null when they no longer hold the role; their history stays.
  roster: RosterRow | null;
  claims: FulfillerOrder[];
  shipped: FulfillerOrder[];
  payouts: FulfillerPayout[];
  paidOre: number;
  // All their payout rows, of which the newest FULFILLER_HISTORY_MAX are listed.
  payoutCount: number;
};

// Undoing a shipment keeps the payout now. Older undos took it back with an adjustment row, and those rows still count.
export const PAYOUT_WHERE = { OR: [{ kind: "fulfilment_payout" }, { kind: "adjustment", reason: { startsWith: "Shipment of ", endsWith: " undone" } }] };

const itemsOf = (lines: { quantity: number; item: { name: string } }[]): string =>
  lines.map((line) => `${line.item.name}${line.quantity > 1 ? ` ×${line.quantity}` : ""}`).join(", ");

const LINES = { select: { quantity: true, item: { select: { name: true } } } } as const;
const CUSTOM_SELECT = { id: true, itemName: true, status: true, claimedById: true, shippedAt: true, deliveredAt: true, orderedAt: true, updatedAt: true, currentQuote: { select: { exactItem: true } } } as const;

export async function fulfillerProfile(personId: string): Promise<FulfillerProfile | null> {
  const person = await db().person.findUnique({ where: { id: personId }, select: { id: true, displayName: true, handle: true } });
  if (!person) return null;
  const [roster, claims, shipped, customOpen, customShipped, payouts, total, payoutCount] = await Promise.all([
    rosterRows().then((rows) => rows.find((row) => row.personId === personId) ?? null),
    db().fulfillmentCommitment.findMany({
      where: { fulfillerId: personId, doneAt: null },
      select: { committedAt: true, order: { select: { id: true, number: true, status: true, lines: LINES } } },
      orderBy: [{ committedAt: "asc" }, { id: "asc" }],
    }),
    db().shopOrder.findMany({
      where: { shippedById: personId },
      select: { id: true, number: true, status: true, updatedAt: true, lines: LINES, events: { where: { status: "shipped" }, select: { at: true }, orderBy: { at: "desc" }, take: 1 } },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: FULFILLER_HISTORY_MAX,
    }),
    db().customOrder.findMany({ where: { claimedById: personId, shippedAt: null, status: "accepted" }, select: CUSTOM_SELECT }),
    db().customOrder.findMany({ where: { claimedById: personId, shippedAt: { not: null } }, select: CUSTOM_SELECT, orderBy: { shippedAt: "desc" }, take: FULFILLER_HISTORY_MAX }),
    db().ledgerEntry.findMany({ where: { personId, ...PAYOUT_WHERE }, select: { id: true, createdAt: true, reason: true, amountOre: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: FULFILLER_HISTORY_MAX }),
    db().ledgerEntry.aggregate({ where: { personId, status: "confirmed", ...PAYOUT_WHERE }, _sum: { amountOre: true } }),
    db().ledgerEntry.count({ where: { personId, ...PAYOUT_WHERE } }),
  ]);
  // Somebody who never fulfilled anything and holds no role has no page.
  if (!roster && claims.length + shipped.length + customOpen.length + customShipped.length + payouts.length === 0) return null;

  const custom = (row: (typeof customOpen)[number], at: Date, status: string): FulfillerOrder => ({
    key: row.id,
    ref: deskRefFor({ kind: "custom", id: row.id }),
    number: `CO-${customOrderShortId(row.id)}`,
    item: row.currentQuote?.exactItem ?? row.itemName ?? "Custom Order",
    status,
    at,
  });
  return {
    personId: person.id,
    name: person.displayName,
    handle: person.handle,
    roster,
    claims: [
      ...claims.map(({ committedAt, order }) => ({ key: order.id, ref: deskRefFor({ kind: "shop", number: order.number }), number: order.number, item: itemsOf(order.lines), status: order.status, at: committedAt })),
      ...customOpen.map((row) => custom(row, row.orderedAt ?? row.updatedAt, row.orderedAt ? "ordered" : "claimed")),
    ],
    shipped: [
      ...shipped.map((order) => ({ key: order.id, ref: deskRefFor({ kind: "shop", number: order.number }), number: order.number, item: itemsOf(order.lines), status: order.status, at: order.events[0]?.at ?? order.updatedAt })),
      ...customShipped.map((row) => custom(row, row.shippedAt ?? row.updatedAt, row.deliveredAt ? "delivered" : "shipped")),
    ].sort((a, b) => b.at.getTime() - a.at.getTime()),
    payouts: payouts.map((entry) => ({ id: entry.id, at: entry.createdAt, reason: entry.reason, amountOre: entry.amountOre })),
    paidOre: total._sum.amountOre ?? 0,
    payoutCount,
  };
}
