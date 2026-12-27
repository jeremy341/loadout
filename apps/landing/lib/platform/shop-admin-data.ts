// The staff side of the real shop catalogue: what owners change on the reviewer site's Shop and Item details pages. Every write is
// audited. Items from the catalogue file (shop.ts) reach the database through the seed; once an owner edits one here, the seed leaves
// its words alone. Photos stay in the catalogue file, so an item made here shows the plain sprite.
//
// A change to a shown item is posted to the shop channel when LOADOUT_SHOP_POSTS is on, unless the owner saves it silently. A
// personal item is never posted.
//
// API:
//   listStaffCatalogue()                                   every item that is not deleted, with its stock rows
//   setShopItemShown(id, shown, actorId, silent?)          shows or hides an item in the participant shop
//   setShopItemStock(id, option, stock, actorId, seen)     sets one option's units left, if they are still what the form showed
//   setShopItemPricing(id, pricing, actorId, now?, silent?, was?) sets the base Ore price and the price links; the seed keeps that
//                                                          price. Refused if the price or a link is no longer what `was` says
//   createShopItem(input, actorId, options)                a new item, for everyone or for one builder (by handle); a taken name is refused
//   editShopItem(id, input, actorId, silent)               name, kind, description, tracks, delivery, limited and, only if given, price
//   deleteShopItem(id, actorId, silent)                    takes the item out of the shop for good; orders keep their lines
//   csvClashes(items)                                      which uploaded names are already in the shop
//   importShopItems(items, replace, actorId, silent)       adds the uploaded items; a clash is replaced or skipped
import type { Prisma } from "../generated/prisma/client";
import { recordAudit } from "./audit";
import type { ShopChanges } from "./bot/shop-posts";
import { announceShopChanges } from "./bot/shop-posts-data";
import { db } from "./db";
import { REVIEWER_GRANT } from "./food-grant";
import { stockForNewItem } from "./shop-rules";
import { checkItem, ITEM_PRICE_MAX, ITEM_STOCK_MAX, newItemId, wholeNumber, type CsvItem, type ItemInput, type RawItem } from "./shop-item-rules";

export const STOCK_MAX = ITEM_STOCK_MAX;
export const PRICE_MAX = ITEM_PRICE_MAX;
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
  blurb: string;
  delivery: string;
  // The one builder a personal item is for.
  reservedFor: string | null;
  stock: { option: string; units: number }[];
};

type Result = { ok: true } | { ok: false; message: string };

// Only public items are news for the shop channel: not a personal item, and not the reviewers' food grant.
const isPublic = (id: string, row: { reservedForId: string | null }): boolean => !row.reservedForId && id !== REVIEWER_GRANT.id;

const wholeUpTo = (value: number, max: number): boolean => Number.isInteger(value) && value >= 0 && value <= max;

export async function listStaffCatalogue(): Promise<StaffCatalogueItem[]> {
  const rows = await db().shopItem.findMany({ where: { deletedAt: null }, include: { stock: { orderBy: { option: "asc" } } }, orderBy: [{ kind: "asc" }, { name: "asc" }] });
  const people = await db().person.findMany({
    where: { id: { in: rows.flatMap((row) => (row.reservedForId ? [row.reservedForId] : [])) } },
    select: { id: true, handle: true, displayName: true },
  });
  const who = new Map(people.map((person) => [person.id, person.handle ? `@${person.handle}` : person.displayName]));
  return rows.map((row) => ({
    blurb: row.blurb,
    delivery: row.delivery,
    reservedFor: row.reservedForId ? (who.get(row.reservedForId) ?? "a removed builder") : null,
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

export async function setShopItemShown(id: string, shown: boolean, actorId: string, silent = false): Promise<Result> {
  let changed: { name: string; baseOre: number } | null = null;
  const result = await db().$transaction(async (tx) => {
    const row = await tx.shopItem.findUnique({ where: { id }, select: { name: true, active: true, baseOre: true, deletedAt: true, reservedForId: true } });
    if (!row || row.deletedAt) return { ok: false as const, message: "That item is not in the shop." };
    if (row.active === shown) return { ok: true as const };
    if (shown && row.baseOre === 0) return { ok: false as const, message: "Give the item a price above 0 before showing it." };
    await tx.shopItem.update({ where: { id }, data: { active: shown } });
    await recordAudit(tx, { actorId, action: shown ? "shop.item.shown" : "shop.item.hidden", targetType: "shop_item", targetId: id, reason: shown ? "An owner showed the item in the shop." : "An owner hid the item from the shop.", before: { active: row.active }, after: { active: shown, name: row.name } });
    if (!silent && isPublic(id, row)) changed = { name: row.name, baseOre: row.baseOre };
    return { ok: true as const };
  });
  // Showing or hiding a public item is news for the shop channel (bot/shop-posts.ts).
  const item = changed as { name: string; baseOre: number } | null;
  if (item) await announceShopChanges({ added: shown ? [item] : [], retired: shown ? [] : [item], changed: [] });
  return result;
}

export function checkStock(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const units = Number(raw.trim());
  return units <= STOCK_MAX ? units : null;
}

// `seen` is the number the staff form showed. The write only lands while the row still holds it, so a form left open across an order
// cannot put back a unit that order took.
export async function setShopItemStock(id: string, option: string, units: number, actorId: string, seen: number): Promise<Result> {
  if (!wholeUpTo(units, STOCK_MAX)) return { ok: false, message: `Enter whole units, from 0 to ${STOCK_MAX.toLocaleString("en-GB")}.` };
  return db().$transaction(async (tx) => {
    const where = { itemId_option: { itemId: id, option } };
    const row = await tx.shopOptionStock.findUnique({ where, select: { id: true } });
    if (!row) return { ok: false as const, message: "That item has no stock row for this option. Run the shop seed first." };
    // The number is checked by the write itself: it waits for an order holding the row, then matches the row as that order left it.
    const written = await tx.shopOptionStock.updateMany({ where: { id: row.id, stock: seen }, data: { stock: units } });
    if (written.count !== 1) {
      const now = await tx.shopOptionStock.findUnique({ where, select: { stock: true } });
      return { ok: false as const, message: `The units left changed while this page was open: there are ${now?.stock ?? 0} now. Check the number and save again.` };
    }
    await recordAudit(tx, { actorId, action: "shop.item.stock", targetType: "shop_item", targetId: id, reason: "An owner set the units left.", before: { option, stock: seen }, after: { option, stock: units } });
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

export type Pricing = { baseOre: number; priceSourceUrl: string; altSourceUrl: string };

export async function setShopItemPricing(id: string, input: { baseOre: number; source: string; altSource: string }, actorId: string, now: Date = new Date(), silent = false, was?: Pricing): Promise<Result> {
  if (!wholeUpTo(input.baseOre, PRICE_MAX)) return { ok: false, message: `Enter a price in whole Ore, from 1 to ${PRICE_MAX.toLocaleString("en-GB")}.` };
  const source = cleanLink(input.source);
  const altSource = cleanLink(input.altSource);
  if (source === null || altSource === null) return { ok: false, message: `Enter each link as a full web address, under ${LINK_MAX} characters.` };
  let repriced: { name: string; oldOre: number } | null = null;
  const result = await db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "ShopItem" WHERE "id" = ${id} FOR UPDATE`;
    const row = await tx.shopItem.findUnique({ where: { id }, select: { name: true, baseOre: true, priceSourceUrl: true, altSourceUrl: true, priceSetAt: true, deletedAt: true, reservedForId: true } });
    if (!row || row.deletedAt) return { ok: false as const, message: "That item is not in the shop." };
    if (was && (row.baseOre !== was.baseOre || row.priceSourceUrl !== was.priceSourceUrl || row.altSourceUrl !== was.altSourceUrl)) {
      return { ok: false as const, message: `The price or a link changed while this page was open (the price is now ${row.baseOre} Ore), so nothing was saved. Reload the page and save again.` };
    }
    if (input.baseOre === 0) return { ok: false as const, message: row.reservedForId ? "A personal item needs a price above 0." : "An item needs a price above 0." };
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
    if (priced && !silent && isPublic(id, row)) repriced = { name: row.name, oldOre: row.baseOre };
    return { ok: true as const };
  });
  const change = repriced as { name: string; oldOre: number } | null;
  if (change) {
    await announceShopChanges({ added: [], retired: [], changed: [{ from: change.name, name: change.name, oldOre: change.oldOre, newOre: input.baseOre, renamed: false, priced: true, described: false, limited: null }] });
  }
  return result;
}

// ---- Items staff make, edit and remove ----

const announce = async (changes: Partial<ShopChanges>): Promise<void> => {
  await announceShopChanges({ added: [], retired: [], changed: [], ...changes });
};

export type CreateOptions = {
  // Units left; a limited or unlimited default when not given.
  stock?: number | null;
  // Make it for one builder, found by handle.
  forHandle?: string;
  // Create it hidden.
  hidden?: boolean;
  silent?: boolean;
};

export type CreateResult = { ok: true; id: string } | { ok: false; message: string };

async function createInTx(tx: Prisma.TransactionClient, value: ItemInput, actorId: string, extra: { stock: number; reservedForId: string | null; hidden: boolean }, now: Date): Promise<string> {
  const id = newItemId(value.name);
  await tx.shopItem.create({
    data: {
      id,
      ...value,
      active: !extra.hidden,
      reservedForId: extra.reservedForId,
      editedAt: now,
      priceSetAt: now,
      stock: { create: { option: "", stock: extra.stock } },
    },
  });
  await recordAudit(tx, {
    actorId,
    action: "shop.item.created",
    targetType: "shop_item",
    targetId: id,
    reason: extra.reservedForId ? "An owner made a personal item for one builder." : "An owner added a shop item.",
    after: { name: value.name, baseOre: value.baseOre, delivery: value.delivery, stock: extra.stock, personal: Boolean(extra.reservedForId) },
  });
  return id;
}

// Whether an item with this name, in any case, is already there for the same audience (everyone, or one builder). The lock makes two
// adds of one name queue, so the second sees the first.
async function nameTaken(tx: Prisma.TransactionClient, name: string, reservedForId: string | null): Promise<boolean> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(lower(${name})))`;
  const rows = await tx.$queryRaw<unknown[]>`SELECT 1 FROM "ShopItem" WHERE lower("name") = lower(${name}) AND "deletedAt" IS NULL AND "reservedForId" IS NOT DISTINCT FROM ${reservedForId} LIMIT 1`;
  return rows.length > 0;
}

export async function createShopItem(input: RawItem, actorId: string, options: CreateOptions = {}, now: Date = new Date()): Promise<CreateResult> {
  const checked = checkItem(input);
  if (!checked.ok) return checked;
  const value = checked.value;
  const handle = (options.forHandle ?? "").trim().replace(/^@/, "").toLowerCase();
  let reservedForId: string | null = null;
  if (options.forHandle !== undefined) {
    if (!handle) return { ok: false, message: "Name the builder the item is for, by handle." };
    const person = await db().person.findFirst({ where: { handle: { equals: handle, mode: "insensitive" }, bannedAt: null }, select: { id: true } });
    if (!person) return { ok: false, message: `No builder has the handle ${handle}.` };
    reservedForId = person.id;
  }
  const stock = reservedForId ? 1 : (options.stock ?? stockForNewItem(value.limited));
  if (wholeNumber(stock, STOCK_MAX) === null) return { ok: false, message: `Enter whole units, from 0 to ${STOCK_MAX.toLocaleString("en-GB")}.` };
  const hidden = options.hidden === true;
  const id = await db().$transaction(async (tx) => {
    if (await nameTaken(tx, value.name, reservedForId)) return null;
    return createInTx(tx, value, actorId, { stock, reservedForId, hidden }, now);
  });
  if (id === null) return { ok: false, message: `"${value.name}" is already in the shop. Edit that item, or give this one a different name.` };
  if (!hidden && !options.silent && !reservedForId) await announce({ added: [{ name: value.name, baseOre: value.baseOre }] });
  return { ok: true, id };
}

type Announced = ShopChanges["changed"][number] | null;

async function editInTx(tx: Prisma.TransactionClient, id: string, input: ItemInput, actorId: string, now: Date, keepPrice = false): Promise<{ ok: true; change: Announced } | { ok: false; message: string }> {
  // Orders lock the stock rows, not the item, so the item is locked here to keep two edits from crossing.
  await tx.$queryRaw`SELECT "id" FROM "ShopItem" WHERE "id" = ${id} FOR UPDATE`;
  const row = await tx.shopItem.findUnique({ where: { id }, select: { name: true, kind: true, blurb: true, tracks: true, delivery: true, limited: true, baseOre: true, active: true, deletedAt: true, reservedForId: true } });
  if (!row || row.deletedAt) return { ok: false, message: "That item is not in the shop." };
  const value = keepPrice ? { ...input, baseOre: row.baseOre } : input;
  if (row.reservedForId && value.baseOre === 0) return { ok: false, message: "A personal item needs a price above 0." };
  if (row.delivery !== value.delivery) {
    // How an open order is fulfilled follows the item, so it cannot change under one.
    const open = await tx.shopOrderLine.count({ where: { itemId: id, order: { status: { in: ["placed", "packed"] } } } });
    if (open > 0) return { ok: false, message: "Finish or cancel its open orders before changing how it is delivered." };
  }
  const priced = row.baseOre !== value.baseOre;
  await tx.shopItem.update({ where: { id }, data: { ...value, editedAt: now, ...(priced ? { priceSetAt: now } : {}) } });
  await recordAudit(tx, {
    actorId,
    action: "shop.item.edited",
    targetType: "shop_item",
    targetId: id,
    reason: "An owner edited the item.",
    before: { name: row.name, kind: row.kind, blurb: row.blurb, tracks: row.tracks, delivery: row.delivery, limited: row.limited, baseOre: row.baseOre },
    after: value,
  });
  const renamed = row.name !== value.name;
  const described = row.blurb !== value.blurb;
  const limited = row.limited === value.limited ? null : value.limited;
  const change = row.active && isPublic(id, row) && (renamed || priced || described || limited !== null)
    ? { from: row.name, name: value.name, oldOre: row.baseOre, newOre: value.baseOre, renamed, priced, described, limited }
    : null;
  return { ok: true, change };
}

export async function editShopItem(id: string, input: RawItem, actorId: string, silent = false, now: Date = new Date()): Promise<Result> {
  // An edit that names no price leaves it alone, so a page loaded before a price change cannot put the old price back.
  const keepPrice = input.baseOre === undefined;
  const checked = checkItem(keepPrice ? { ...input, baseOre: 1 } : input);
  if (!checked.ok) return checked;
  const result = await db().$transaction((tx) => editInTx(tx, id, checked.value, actorId, now, keepPrice));
  if (!result.ok) return result;
  if (result.change && !silent) await announce({ changed: [result.change] });
  return { ok: true };
}

export async function deleteShopItem(id: string, actorId: string, silent = false, now: Date = new Date()): Promise<Result> {
  let gone: { name: string } | null = null;
  const result = await db().$transaction(async (tx): Promise<Result> => {
    const row = await tx.shopItem.findUnique({ where: { id }, select: { name: true, active: true, deletedAt: true, reservedForId: true } });
    if (!row || row.deletedAt) return { ok: false, message: "That item is not in the shop." };
    await tx.shopItem.update({ where: { id }, data: { deletedAt: now, active: false } });
    await tx.shopSave.deleteMany({ where: { itemId: id } });
    await recordAudit(tx, { actorId, action: "shop.item.deleted", targetType: "shop_item", targetId: id, reason: "An owner deleted the item. Its orders are kept.", before: { name: row.name, active: row.active } });
    if (row.active && isPublic(id, row) && !silent) gone = { name: row.name };
    return { ok: true };
  });
  const item = gone as { name: string } | null;
  if (item) await announce({ retired: [item] });
  return result;
}

// The ids of the shop items (not personal, not deleted) whose name is already taken, by lower-case name.
export async function csvClashes(names: readonly string[]): Promise<Record<string, { id: string; baseOre: number }>> {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  const rows = await db().shopItem.findMany({ where: { deletedAt: null, reservedForId: null }, select: { id: true, name: true, baseOre: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const clashes: Record<string, { id: string; baseOre: number }> = {};
  for (const row of rows) {
    const key = row.name.toLowerCase();
    if (wanted.has(key)) clashes[key] ??= { id: row.id, baseOre: row.baseOre };
  }
  return clashes;
}

export type ImportResult = { ok: true; added: number; replaced: number; skipped: number; errors: string[] };

// Adds the uploaded items. One whose name is taken is replaced when its lower-case name is in `replace`, and skipped otherwise. A
// replaced item keeps its kind, tracks, delivery and stock unless the file gives them.
export async function importShopItems(items: readonly CsvItem[], replace: readonly string[], actorId: string, silent = false, now: Date = new Date()): Promise<ImportResult> {
  const clashes = await csvClashes(items.map((item) => item.name));
  const chosen = new Set(replace.map((name) => name.toLowerCase()));
  const summary: ImportResult = { ok: true, added: 0, replaced: 0, skipped: 0, errors: [] };
  const added: ShopChanges["added"] = [];
  const changed: ShopChanges["changed"] = [];
  for (const { line, stock, ...value } of items) {
    const clash = clashes[value.name.toLowerCase()];
    if (!clash) {
      await db().$transaction((tx) => createInTx(tx, value, actorId, { stock: stock ?? stockForNewItem(value.limited), reservedForId: null, hidden: false }, now));
      added.push({ name: value.name, baseOre: value.baseOre });
      summary.added += 1;
      continue;
    }
    if (!chosen.has(value.name.toLowerCase())) {
      summary.skipped += 1;
      continue;
    }
    const outcome = await db().$transaction(async (tx) => {
      const current = await tx.shopItem.findUniqueOrThrow({ where: { id: clash.id }, select: { kind: true, blurb: true, tracks: true, delivery: true, limited: true } });
      const merged = checkItem({
        ...value,
        kind: value.kind === "Other" ? current.kind : value.kind,
        blurb: value.blurb || current.blurb,
        tracks: value.tracks.length ? value.tracks : current.tracks,
        delivery: current.delivery,
        limited: value.limited || current.limited,
      });
      if (!merged.ok) return merged;
      const edited = await editInTx(tx, clash.id, merged.value, actorId, now);
      if (edited.ok && stock !== null) await tx.shopOptionStock.updateMany({ where: { itemId: clash.id, option: "" }, data: { stock } });
      return edited;
    });
    if (!outcome.ok) summary.errors.push(`Line ${line}: ${outcome.message}`);
    else {
      summary.replaced += 1;
      if ("change" in outcome && outcome.change) changed.push(outcome.change);
    }
  }
  if (!silent && (added.length > 0 || changed.length > 0)) await announce({ added, changed });
  return summary;
}
