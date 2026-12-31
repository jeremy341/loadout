// The Budget page's live read. Server only, read only: every figure is worked out from tables that already exist each time the page
// loads, so it is always today's. The sums are in lib/reviewer/budget.ts, the same ones the sample uses.
//   liveBudgetData(client?, now?, people?) -> BudgetData   people narrows every read to those ids (the database test uses it)
// What it reads:
// - Builders: each person's Ore balance on the ledger, confirmed and pending (pending Ore becomes spendable once confirmed), and the
//   biggest discount they could get today from their credited hours, the Field Requisitions they have not used and any shop-wide sale
//   running now.
// - Orders: shop orders that are not cancelled, open while placed (their items are not bought yet), with what was paid and the items'
//   price before discounts (budgetOreOf); and accepted Custom Orders, which stay open because buying one is not recorded yet.
// - Tracks: credited hours per track and how many people have them; and all credited hours, for the expected funding.
// - Reviewer pay: review payouts owed (pending) and paid out, in Ore, per reviewer. Cancelled payouts are left out.
// Volume: one grouped read each for the ledger, credited minutes and requisitions, and every non-cancelled order with its lines. Fine
// for a programme of this size; a much larger one would sum the orders by month in SQL.
import type { Prisma } from "../generated/prisma/client";
import type { BudgetBuilder, BudgetData, BudgetOrder, BudgetReviewer, BudgetTrackRow } from "../reviewer/budget";
import { creditedTrackMinutesForAll, type CreditedTrackMinutes } from "./credited-progress-data";
import { db } from "./db";
import { activeSalePercent } from "./shop-sale-data";
import { addOre, oreOf } from "./staff-pay";
import { budgetOreOf } from "./fulfilment-desk";
import { balances, shownAmount } from "./ledger";
import { TRACKS, type Track } from "./progress";
import { bestDiscountPercent, requisitionsAvailable, requisitionsEarned, type RequisitionCounts } from "./requisitions";
import type { TrackHours } from "./shop";

type Reader = Pick<Prisma.TransactionClient, "$queryRaw" | "ledgerEntry" | "requisitionUse" | "shopOrder" | "customOrderAcceptance" | "reviewPayout" | "shopSale" | "person">;

const isTrack = (value: string | null): value is Track => value !== null && (TRACKS as readonly string[]).includes(value);
const noHours = (): TrackHours => ({ Tools: 0, Systems: 0, Compute: 0, Hardware: 0 });

export async function liveBudgetData(client: Reader = db(), now: Date = new Date(), people?: readonly string[]): Promise<BudgetData> {
  const who = people ? { personId: { in: [...people] } } : {};
  const [ledger, allCredited, used, shopOrders, customOrders, payouts, salePercent] = await Promise.all([
    client.ledgerEntry.groupBy({ by: ["personId", "status"], where: who, _sum: { amountOre: true, partTenths: true } }),
    creditedTrackMinutesForAll(client),
    client.requisitionUse.groupBy({ by: ["personId", "track"], where: { ...who, OR: [{ orderId: null }, { order: { status: { not: "cancelled" } } }] }, _count: { _all: true } }),
    client.shopOrder.findMany({
      where: { ...who, status: { not: "cancelled" } },
      select: { status: true, createdAt: true, totalOre: true, lines: { select: { quantity: true, baseUnitOre: true, item: { select: { baseOre: true } } } } },
    }),
    client.customOrderAcceptance.findMany({ where: { ...who, order: { status: { not: "cancelled" } } }, select: { totalOre: true, acceptedAt: true, quote: { select: { baseOre: true } }, order: { select: { orderedAt: true } } } }),
    client.reviewPayout.groupBy({ by: ["reviewerId", "status"], where: { ...(people ? { reviewerId: { in: [...people] } } : {}), status: { in: ["pending", "paid"] } }, _sum: { amountTenths: true }, _count: { _all: true } }),
    activeSalePercent(client, now),
  ]);
  const credited = people ? allCredited.filter((row) => people.includes(row.personId)) : allCredited;
  const hours = hoursByPerson(credited);
  const spent = requisitionsSpent(used);
  const builders = [...ledgerByPerson(ledger)].map(([personId, entries]) => builderFrom(entries, hours.get(personId) ?? noHours(), spent.get(personId) ?? {}, salePercent));
  const orders: BudgetOrder[] = [
    ...shopOrders.map((order) => ({ open: order.status === "placed", placedAt: order.createdAt, paidOre: order.totalOre, baseOre: budgetOreOf(order.lines, order.totalOre) })),
    ...customOrders.map((order) => ({ open: !order.order.orderedAt, placedAt: order.acceptedAt, paidOre: order.totalOre, baseOre: Math.max(order.quote.baseOre, order.totalOre) })),
  ];
  const reviewers = await reviewerRows(client, payouts);
  const payOf = (key: "pendingOre" | "paidOre") => reviewers.reduce((sum, row) => addOre(sum, row[key]), 0);
  return { live: true, readAt: now, builders, orders, tracks: trackRows(credited), approvedHours: credited.reduce((sum, row) => sum + row.minutes, 0) / 60, reviewerPay: { pendingOre: payOf("pendingOre"), paidOre: payOf("paidOre") }, reviewers, salePercent };
}

// Each reviewer's payouts, most still owed first, with their display name.
async function reviewerRows(client: Reader, payouts: readonly { reviewerId: string; status: string; _sum: { amountTenths: number | null }; _count: { _all: number } }[]): Promise<BudgetReviewer[]> {
  if (!payouts.length) return [];
  const ids = [...new Set(payouts.map((row) => row.reviewerId))];
  const named = await client.person.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } });
  const rows = ids.map((id) => {
    const of = (status: string) => payouts.find((row) => row.reviewerId === id && row.status === status);
    return {
      id,
      name: named.find((person) => person.id === id)?.displayName ?? "Unknown reviewer",
      paidOre: oreOf(of("paid")?._sum.amountTenths ?? 0),
      pendingOre: oreOf(of("pending")?._sum.amountTenths ?? 0),
      paidCount: of("paid")?._count._all ?? 0,
      pendingCount: of("pending")?._count._all ?? 0,
    };
  });
  return rows.sort((a, b) => b.pendingOre - a.pendingOre || b.paidOre - a.paidOre || a.name.localeCompare(b.name));
}

// Credited hours per person, per track. A project with no track, or one that is not a track, counts for nobody here.
function hoursByPerson(credited: readonly CreditedTrackMinutes[]): Map<string, TrackHours> {
  const hours = new Map<string, TrackHours>();
  for (const row of credited.filter((entry) => isTrack(entry.track))) {
    const person = hours.get(row.personId) ?? noHours();
    person[row.track as Track] += row.minutes / 60;
    hours.set(row.personId, person);
  }
  return hours;
}

// Credited hours in each track, and how many people have some.
function trackRows(credited: readonly CreditedTrackMinutes[]): BudgetTrackRow[] {
  return TRACKS.map((track) => {
    const rows = credited.filter((row) => row.track === track);
    return { track, hours: rows.reduce((sum, row) => sum + row.minutes / 60, 0), builders: new Set(rows.map((row) => row.personId)).size };
  });
}

// Field Requisitions each person has spent, per track.
function requisitionsSpent(used: readonly { personId: string; track: string; _count: { _all: number } }[]): Map<string, Partial<RequisitionCounts>> {
  const spent = new Map<string, Partial<RequisitionCounts>>();
  for (const row of used.filter((entry) => isTrack(entry.track))) {
    const person = spent.get(row.personId) ?? {};
    person[row.track as Track] = (person[row.track as Track] ?? 0) + row._count._all;
    spent.set(row.personId, person);
  }
  return spent;
}

function ledgerByPerson(ledger: readonly { personId: string; status: string; _sum: { amountOre: number | null; partTenths?: number | null } }[]): Map<string, { status: string; amountOre: number }[]> {
  const groups = new Map<string, { status: string; amountOre: number }[]>();
  for (const row of ledger) groups.set(row.personId, [...(groups.get(row.personId) ?? []), { status: row.status, amountOre: shownAmount(row._sum) }]);
  return groups;
}

// A builder's Ore still to spend, confirmed and pending and never below zero, and the biggest discount they could get today.
function builderFrom(entries: readonly { status: string; amountOre: number }[], approved: TrackHours, spent: Partial<RequisitionCounts>, salePercent: number): BudgetBuilder {
  const held = balances(entries);
  return { balanceOre: Math.max(0, held.confirmed + held.pending), bestDiscountPercent: bestDiscountPercent(approved, requisitionsAvailable(requisitionsEarned(approved), spent), salePercent) };
}
