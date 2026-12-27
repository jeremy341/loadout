// "Wishlist demand" on Program stats > Shop: who saved each catalogue item against who ordered it, as of now. Aggregate only: no
// builder is named, an item saved by fewer than MIN_GROUP builders is left out, smaller counts read as withheld, and personal
// items never appear. Server only; the page is owner-gated. The sums above the loader are pure.
//   saved    builders who have the item on their wishlist now
//   orders   orders for it that were not cancelled, all time
//   now      savers whose confirmed Ore covers their price today (level discount and any sale; no Field Requisition, levels not checked)
//   close    savers short of it, but holding CLOSE_SHARE of the price or more
import { creditedTrackMinutesForAll } from "./credited-progress-data";
import { db } from "./db";
import { REVIEWER_GRANT } from "./food-grant";
import { safeCount } from "./program-people-stats";
import { MIN_GROUP } from "./program-stats";
import { TRACKS } from "./progress";
import { priceFor, shopItemById, type TrackHours } from "./shop";
import { shopItemFromRow } from "./shop-rules";
import { activeSalePercent } from "./shop-sale-data";

/** Provisional: the share of the price that counts as close. */
export const CLOSE_SHARE = 0.75;

export type Demand = { name: string; saved: number; orders: number | null; now: number | null; close: number | null };

export function demandRow(name: string, savers: readonly { ore: number; price: number }[], orders: readonly { orderId: string; personId: string }[]): Demand | null {
  if (savers.length < MIN_GROUP) return null;
  const buyers = new Set(orders.map((o) => o.personId)).size;
  return {
    name,
    saved: savers.length,
    orders: safeCount(buyers) === null ? null : new Set(orders.map((o) => o.orderId)).size,
    now: safeCount(savers.filter((s) => s.ore >= s.price).length),
    close: safeCount(savers.filter((s) => s.ore < s.price && s.ore >= s.price * CLOSE_SHARE).length),
  };
}

const noHours = (): TrackHours => ({ Tools: 0, Systems: 0, Compute: 0, Hardware: 0 });

export async function loadWishlistStats(clock: Date = new Date()) {
  const items = await db().shopItem.findMany({
    where: { id: { not: REVIEWER_GRANT.id }, active: true, deletedAt: null, reservedForId: null, saves: { some: {} } },
    include: { saves: { where: { person: { bannedAt: null } }, select: { personId: true } } },
  });
  const wanted = items.filter((item) => item.saves.length >= MIN_GROUP);
  // Items saved, but by too few to show.
  const hidden = items.some((item) => item.saves.length > 0 && item.saves.length < MIN_GROUP);
  if (wanted.length === 0) return { rows: [] as Demand[], hidden };

  const people = [...new Set(wanted.flatMap((item) => item.saves.map((save) => save.personId)))];
  const [balances, credited, lines, sale] = await Promise.all([
    db().ledgerEntry.groupBy({ by: ["personId"], where: { personId: { in: people }, status: "confirmed" }, _sum: { amountOre: true } }),
    creditedTrackMinutesForAll(db()),
    db().shopOrderLine.findMany({
      where: { itemId: { in: wanted.map((item) => item.id) }, order: { status: { not: "cancelled" } } },
      select: { itemId: true, orderId: true, order: { select: { personId: true } } },
    }),
    activeSalePercent(db(), clock),
  ]);
  const ore = new Map(balances.map((row) => [row.personId, row._sum.amountOre ?? 0]));
  const hours = new Map<string, TrackHours>();
  for (const row of credited) {
    const track = TRACKS.find((t) => t === row.track);
    if (!track) continue;
    const mine = hours.get(row.personId) ?? noHours();
    mine[track] += row.minutes / 60;
    hours.set(row.personId, mine);
  }

  const rows = wanted.flatMap((item) => {
    const shown = shopItemFromRow(item, shopItemById(item.id));
    const savers = item.saves.map(({ personId }) => ({ ore: ore.get(personId) ?? 0, price: priceFor(shown, hours.get(personId) ?? noHours(), sale).final }));
    const orders = lines.filter((line) => line.itemId === item.id).map((line) => ({ orderId: line.orderId, personId: line.order.personId }));
    return demandRow(item.name, savers, orders) ?? [];
  });
  return { rows: rows.sort((a, b) => b.saved - a.saved || a.name.localeCompare(b.name)), hidden };
}

export type WishlistStats = Awaited<ReturnType<typeof loadWishlistStats>>;
