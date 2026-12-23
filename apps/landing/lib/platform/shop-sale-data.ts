// The shop-wide sale in the database (the rules are in shop-sale.ts). Owners set and end it on the staff Shop page; both are audited.
//
// API:
//   readShopSale(client?)                       the stored sale, ended or not, or null
//   activeSalePercent(client?, now?)            the percent running now, or 0; checkout reads it inside its own transaction
//   setShopSale(sale, actorId)                  starts or changes the sale
//   endShopSale(actorId)                        ends it now (deletes the row); ending when there is none is not an error
import type { Prisma } from "../generated/prisma/client";
import { recordAudit } from "./audit";
import { announceShopSale } from "./bot/shop-posts-data";
import { db } from "./db";
import { salePercentAt, type ShopSale } from "./shop-sale";

type SaleReader = Pick<Prisma.TransactionClient, "shopSale">;
const ID = "shop";

export async function readShopSale(client: SaleReader = db()): Promise<ShopSale | null> {
  const row = await client.shopSale.findUnique({ where: { id: ID }, select: { percent: true, endsAt: true } });
  return row ? { percent: row.percent, endsAt: row.endsAt } : null;
}

export async function activeSalePercent(client: SaleReader = db(), now: Date = new Date()): Promise<number> {
  return salePercentAt(await readShopSale(client), now);
}

const asJson = (sale: ShopSale | null) => (sale ? { percent: sale.percent, endsAt: sale.endsAt?.toISOString() ?? null } : null);

export async function setShopSale(sale: ShopSale, actorId: string): Promise<{ ok: true }> {
  const result = await db().$transaction(async (tx) => {
    const before = await readShopSale(tx);
    await tx.shopSale.upsert({ where: { id: ID }, create: { id: ID, percent: sale.percent, endsAt: sale.endsAt, setById: actorId }, update: { percent: sale.percent, endsAt: sale.endsAt, setById: actorId } });
    await recordAudit(tx, { actorId, action: "shop.sale.set", targetType: "shop_sale", targetId: ID, reason: before ? "An owner changed the shop-wide sale." : "An owner started a shop-wide sale.", before: asJson(before) ?? undefined, after: asJson(sale) ?? undefined });
    return { ok: true as const };
  });
  await announceShopSale(sale);
  return result;
}

export async function endShopSale(actorId: string): Promise<{ ok: true }> {
  let ended = false;
  const result = await db().$transaction(async (tx) => {
    const before = await readShopSale(tx);
    if (!before) return { ok: true as const };
    await tx.shopSale.delete({ where: { id: ID } });
    await recordAudit(tx, { actorId, action: "shop.sale.ended", targetType: "shop_sale", targetId: ID, reason: "An owner ended the shop-wide sale.", before: asJson(before) ?? undefined });
    ended = true;
    return { ok: true as const };
  });
  if (ended) await announceShopSale(null);
  return result;
}
