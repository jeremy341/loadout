// The staff side of the real shop catalogue: what owners change on the reviewer site's Shop and Item details pages. Every write is
// audited. Names, descriptions, photos and kinds stay in the catalogue file (shop.ts) and reach the database through the seed; the
// price, the price links, whether an item is shown and its stock are the owners' to change here.
//
// API:
//   listStaffCatalogue()                                   every seeded item, shown or hidden, with its stock rows
//   setShopItemShown(id, shown, actorId)                   shows or hides an item in the participant shop
//   setShopItemStock(id, option, stock, actorId)           sets one option's units left
//   setShopItemPricing(id, pricing, actorId)               sets the base Ore price and the price links; the seed keeps that price
import { recordAudit } from "./audit";
import { db } from "./db";

export const STOCK_MAX = 100_000;
export const PRICE_MAX = 100_000;
export const LINK_MAX = 500;

export type StaffCatalogueItem = {
  id: string;
  name: string;
  kind: string;
  tracks: string[];
  baseOre: number;
  limited: boolean;
  shown: boolean;
  priceSetAt: Date | null;
  priceSourceUrl: string;
  altSourceUrl: string;
  stock: { option: string; units: number }[];
};

type Result = { ok: true } | { ok: false; message: string };

const wholeUpTo = (value: number, max: number): boolean => Number.isInteger(value) && value >= 0 && value <= max;

export async function listStaffCatalogue(): Promise<StaffCatalogueItem[]> {
  const rows = await db().shopItem.findMany({ include: { stock: { orderBy: { option: "asc" } } }, orderBy: [{ kind: "asc" }, { name: "asc" }] });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    kind: row.kind,
    tracks: row.tracks,
    baseOre: row.baseOre,
    limited: row.limited,
    shown: row.active,
    priceSetAt: row.priceSetAt,
    priceSourceUrl: row.priceSourceUrl,
    altSourceUrl: row.altSourceUrl,
    stock: row.stock.map((entry) => ({ option: entry.option, units: entry.stock })),
  }));
}

export async function setShopItemShown(id: string, shown: boolean, actorId: string): Promise<Result> {
  return db().$transaction(async (tx) => {
    const row = await tx.shopItem.findUnique({ where: { id }, select: { name: true, active: true } });
    if (!row) return { ok: false as const, message: "That item is not in the shop." };
    if (row.active === shown) return { ok: true as const };
    await tx.shopItem.update({ where: { id }, data: { active: shown } });
    await recordAudit(tx, { actorId, action: shown ? "shop.item.shown" : "shop.item.hidden", targetType: "shop_item", targetId: id, reason: shown ? "An owner showed the item in the shop." : "An owner hid the item from the shop.", before: { active: row.active }, after: { active: shown, name: row.name } });
    return { ok: true as const };
  });
}

export function checkStock(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const units = Number(raw.trim());
  return units <= STOCK_MAX ? units : null;
}

export async function setShopItemStock(id: string, option: string, units: number, actorId: string): Promise<Result> {
  if (!wholeUpTo(units, STOCK_MAX)) return { ok: false, message: `Enter whole units, from 0 to ${STOCK_MAX.toLocaleString("en-GB")}.` };
  return db().$transaction(async (tx) => {
    // The order transaction locks this row while it takes units, so this write waits for an order in flight and never undoes it.
    const row = await tx.shopOptionStock.findUnique({ where: { itemId_option: { itemId: id, option } }, select: { id: true, stock: true } });
    if (!row) return { ok: false as const, message: "That item has no stock row for this option. Run the shop seed first." };
    await tx.shopOptionStock.update({ where: { id: row.id }, data: { stock: units } });
    await recordAudit(tx, { actorId, action: "shop.item.stock", targetType: "shop_item", targetId: id, reason: "An owner set the units left.", before: { option, stock: row.stock }, after: { option, stock: units } });
    return { ok: true as const };
  });
}

const WEB = new Set(["https:", "http:"]);

// A web address, or "" for none. Anything else (too long, not a URL, another scheme) is null.
function cleanLink(raw: string): string | null {
  const link = raw.trim();
  if (!link) return "";
  const url = link.length <= LINK_MAX && URL.canParse(link) ? new URL(link) : null;
  return url && WEB.has(url.protocol) ? url.toString() : null;
}

export async function setShopItemPricing(id: string, input: { baseOre: number; source: string; altSource: string }, actorId: string, now: Date = new Date()): Promise<Result> {
  if (!wholeUpTo(input.baseOre, PRICE_MAX)) return { ok: false, message: `Enter a price in whole Ore, from 0 to ${PRICE_MAX.toLocaleString("en-GB")}.` };
  const source = cleanLink(input.source);
  const altSource = cleanLink(input.altSource);
  if (source === null || altSource === null) return { ok: false, message: `Enter each link as a full web address, under ${LINK_MAX} characters.` };
  return db().$transaction(async (tx) => {
    const row = await tx.shopItem.findUnique({ where: { id }, select: { name: true, baseOre: true, priceSourceUrl: true, altSourceUrl: true, priceSetAt: true } });
    if (!row) return { ok: false as const, message: "That item is not in the shop." };
    const priced = row.baseOre !== input.baseOre;
    await tx.shopItem.update({
      where: { id },
      // Only a new price marks the item as priced by hand, so saving the links alone leaves the catalogue file's price in charge.
      data: { baseOre: input.baseOre, priceSourceUrl: source, altSourceUrl: altSource, ...(priced ? { priceSetAt: now } : {}) },
    });
    await recordAudit(tx, {
      actorId,
      action: "shop.item.pricing",
      targetType: "shop_item",
      targetId: id,
      reason: priced ? "An owner changed the item's price." : "An owner changed the item's price links.",
      before: { baseOre: row.baseOre, priceSourceUrl: row.priceSourceUrl, altSourceUrl: row.altSourceUrl },
      after: { baseOre: input.baseOre, priceSourceUrl: source, altSourceUrl: altSource, name: row.name },
    });
    return { ok: true as const };
  });
}
