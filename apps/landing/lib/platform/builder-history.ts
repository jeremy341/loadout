// One builder's Ore history and shop orders, for their staff page. Server only, read only; the page is owner-gated. No address,
// note or delivery code is read. A banned builder's rows show too: their Ore is frozen, not gone.
import { db } from "./db";
import { DESK_STAGE_LABEL, deskRefFor, deskStage } from "./fulfilment-desk";
import { shownAmount } from "./ledger";

export const BUILDER_HISTORY_MAX = 100;

export type BuilderOreRow = { id: string; createdAt: Date; amountOre: number; status: string; reason: string };
export type BuilderOrderRow = { id: string; number: string; ref: string; items: string; status: string; totalOre: number; createdAt: Date };
// The newest BUILDER_HISTORY_MAX of each, with how many there are in all.
export type BuilderHistory = { ore: BuilderOreRow[]; oreCount: number; orders: BuilderOrderRow[]; orderCount: number };

export async function builderHistory(personId: string): Promise<BuilderHistory> {
  const newest = [{ createdAt: "desc" as const }, { id: "desc" as const }];
  const [ore, oreCount, orders, orderCount] = await Promise.all([
    db().ledgerEntry.findMany({ where: { personId }, orderBy: newest, take: BUILDER_HISTORY_MAX, select: { id: true, createdAt: true, amountOre: true, partTenths: true, status: true, reason: true } }),
    db().ledgerEntry.count({ where: { personId } }),
    db().shopOrder.findMany({
      where: { personId },
      orderBy: newest,
      take: BUILDER_HISTORY_MAX,
      select: {
        id: true,
        number: true,
        status: true,
        totalOre: true,
        createdAt: true,
        lines: { select: { quantity: true, option: true, item: { select: { name: true } } } },
        commitments: { where: { doneAt: null }, take: 1, select: { id: true } },
      },
    }),
    db().shopOrder.count({ where: { personId } }),
  ]);
  return {
    ore: ore.map(({ partTenths, ...row }) => ({ ...row, amountOre: shownAmount({ amountOre: row.amountOre, partTenths }) })),
    oreCount,
    orderCount,
    orders: orders.map((order) => {
      const stage = deskStage(order.status, order.commitments.length > 0);
      return {
        id: order.id,
        number: order.number,
        ref: deskRefFor({ kind: "shop", number: order.number }),
        items: order.lines.map((line) => `${line.item.name}${line.option ? ` (${line.option})` : ""}${line.quantity > 1 ? ` × ${line.quantity}` : ""}`).join(", "),
        status: stage ? DESK_STAGE_LABEL[stage] : order.status,
        totalOre: order.totalOre,
        createdAt: order.createdAt,
      };
    }),
  };
}
