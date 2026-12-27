// Fulfillers ranked by orders completed, for the owner's Fulfillers page. Server only, read only. "Completed" is what the roster
// calls Shipped (shop orders they sent plus Custom Orders they claimed that have shipped) and the Ore is what a fulfiller's own page
// shows as paid, so the three agree. Someone who no longer holds the role stays ranked; a banned person is left out, as on the roster.
import { db } from "./db";
import { PAYOUT_WHERE } from "./fulfiller-profile";

export type FulfillerRank = { rank: number; personId: string; name: string; handle: string | null; completed: number; paidOre: number };

export async function fulfillerLeaderboard(): Promise<FulfillerRank[]> {
  const [shipped, custom, paid] = await Promise.all([
    db().shopOrder.groupBy({ by: ["shippedById"], where: { shippedById: { not: null } }, _count: { _all: true } }),
    db().customOrder.groupBy({ by: ["claimedById"], where: { claimedById: { not: null }, shippedAt: { not: null } }, _count: { _all: true } }),
    db().ledgerEntry.groupBy({ by: ["personId"], where: { status: "confirmed", ...PAYOUT_WHERE }, _sum: { amountOre: true } }),
  ]);
  const totals = new Map<string, { completed: number; paidOre: number }>();
  const of = (id: string) => {
    let row = totals.get(id);
    if (!row) totals.set(id, (row = { completed: 0, paidOre: 0 }));
    return row;
  };
  for (const row of shipped) of(row.shippedById!).completed += row._count._all;
  for (const row of custom) of(row.claimedById!).completed += row._count._all;
  for (const row of paid) of(row.personId).paidOre += row._sum.amountOre ?? 0;
  const people = await db().person.findMany({ where: { id: { in: [...totals.keys()] }, bannedAt: null }, select: { id: true, displayName: true, handle: true } });
  const rows = people
    .map((person) => ({ personId: person.id, name: person.displayName, handle: person.handle, ...totals.get(person.id)! }))
    .filter((row) => row.completed > 0 || row.paidOre > 0)
    .sort((a, b) => b.completed - a.completed || b.paidOre - a.paidOre || a.name.localeCompare(b.name));
  // Equal figures share a place.
  let rank = 0;
  return rows.map((row, i) => {
    if (i === 0 || row.completed !== rows[i - 1]!.completed || row.paidOre !== rows[i - 1]!.paidOre) rank = i + 1;
    return { rank, ...row };
  });
}
