// Shop change posts: one line in the shop channel when the seed (scripts/seed-shop.ts) adds, retires or changes an item. Pure: no database;
// every function has a bun test (shop-posts.test.ts). The queueing wrapper is announceShopChanges in shop-posts-data.ts.
//
// Only the catalog fields are compared: the name, the price in Ore, the description and limited availability. Stock is never a change. Prices are provisional
// and the header says so. The text always fits the outbox limit: lines past the budget are replaced by "and N more".
//
// API:
//   type ShopSnapshot = { id, name, baseOre, blurb, limited, active }     an item as it is stored before the seed
//   type CatalogItem = { id, name, baseOre, blurb, limited? }              an item as the static catalog has it
//   shopChanges(before, catalog, retiredIds) -> ShopChanges      empty when nothing is stored yet (the first seed posts nothing)
//   shopPostText(changes) -> string | null                       null when nothing changed
//   shopPostConfig(env?) -> { channelId } | null                 LOADOUT_SHOP_POSTS is exactly "on" and LOADOUT_SHOP_CHANNEL_ID is a channel's Slack id
import { postSafeText } from "./channel-posts";
import { OUTBOX_TEXT_MAX } from "./outbox";

export const SHOP_HEADER = "Shop update (prices are provisional):";
const NAME_MAX = 40;
const MORE_RESERVE = 30;
const CHANNEL = /^[CG][A-Z0-9]{8,20}$/;

export type ShopSnapshot = { id: string; name: string; baseOre: number; blurb: string; limited: boolean; active: boolean };
export type CatalogItem = { id: string; name: string; baseOre: number; blurb: string; limited?: boolean };
export type ShopChange = { from: string; name: string; oldOre: number; newOre: number; renamed: boolean; priced: boolean; described: boolean; limited: boolean | null };
export type ShopChanges = {
  added: { name: string; baseOre: number }[];
  retired: { name: string }[];
  changed: ShopChange[];
};

export function shopChanges(before: readonly ShopSnapshot[], catalog: readonly CatalogItem[], retiredIds: readonly string[]): ShopChanges {
  if (before.length === 0) return { added: [], retired: [], changed: [] };
  const rows = new Map(before.map((row) => [row.id, row]));
  return {
    added: catalog.filter((item) => !rows.has(item.id)).map((item) => ({ name: item.name, baseOre: item.baseOre })),
    retired: before.filter((row) => row.active && retiredIds.includes(row.id)).map((row) => ({ name: row.name })),
    changed: catalog.flatMap((item) => changeOf(rows.get(item.id), item)),
  };
}

function changeOf(row: ShopSnapshot | undefined, item: CatalogItem): ShopChange[] {
  if (!row) return [];
  const renamed = row.name !== item.name;
  const priced = row.baseOre !== item.baseOre;
  const described = row.blurb !== item.blurb;
  const isLimited = Boolean(item.limited);
  const limited = row.limited === isLimited ? null : isLimited;
  if (![renamed, priced, described, limited !== null].some(Boolean)) return [];
  return [{ from: row.name, name: item.name, oldOre: row.baseOre, newOre: item.baseOre, renamed, priced, described, limited }];
}

function limitedLine(limited: boolean): string {
  return limited ? "now limited" : "no longer limited";
}

function changedLine(change: ShopChange): string {
  const parts = [
    change.renamed ? `renamed to ${postSafeText(change.name, NAME_MAX)}` : "",
    change.priced ? `price ${change.oldOre} to ${change.newOre} Ore` : "",
    change.described ? "description changed" : "",
    change.limited === null ? "" : limitedLine(change.limited),
  ].filter((part) => part !== "");
  return `~ ${postSafeText(change.from, NAME_MAX)}: ${parts.join("; ")}`;
}

// Keeps whole lines while they fit the budget, then says how many were left out. The reserve covers the "and N more" line.
function fitLines(lines: readonly string[]): string {
  const budget = OUTBOX_TEXT_MAX - MORE_RESERVE - SHOP_HEADER.length - 1;
  const kept: string[] = [];
  let used = 0;
  for (const line of lines) {
    if (used + line.length + 1 > budget) break;
    kept.push(line);
    used += line.length + 1;
  }
  const more = lines.length - kept.length;
  return [SHOP_HEADER, ...kept, ...(more > 0 ? [`and ${more} more`] : [])].join("\n");
}

export function shopPostText(changes: ShopChanges): string | null {
  const lines = [
    ...changes.added.map((item) => `+ ${postSafeText(item.name, NAME_MAX)}, ${item.baseOre} Ore`),
    ...changes.retired.map((item) => `- ${postSafeText(item.name, NAME_MAX)}`),
    ...changes.changed.map(changedLine),
  ];
  return lines.length === 0 ? null : fitLines(lines);
}

export function shopPostConfig(env: Record<string, string | undefined> = process.env): { channelId: string } | null {
  if (env.LOADOUT_SHOP_POSTS !== "on") return null;
  const channelId = (env.LOADOUT_SHOP_CHANNEL_ID ?? "").trim();
  return CHANNEL.test(channelId) ? { channelId } : null;
}
