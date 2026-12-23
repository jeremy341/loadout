// Messages for the shop channel about catalog changes. Pure: no database; tested in shop-posts.test.ts. The queueing is in
// shop-posts-data.ts.
//
// Only catalog fields are compared: name, price in Ore, description and limited availability. Stock is never a change, and a
// description is reported as changed without being quoted. The first line says prices are provisional. A message always fits the
// outbox limit: changes that do not fit are counted on a last line.
//
// API:
//   type ShopSnapshot = { id, name, baseOre, blurb, limited, active }     an item as it is stored before the seed
//   type CatalogItem = { id, name, baseOre, blurb, limited? }              an item as the static catalog has it
//   shopChanges(before, catalog, retiredIds) -> ShopChanges      empty when nothing is stored yet (the first seed posts nothing)
//   shopPostText(changes) -> string | null                       null when nothing changed
//   shopPostConfig(env?) -> { channelId } | null                 LOADOUT_SHOP_POSTS is exactly "on" and LOADOUT_SHOP_CHANNEL_ID is a channel's Slack id
import { postSafeText } from "./channel-posts";
import { OUTBOX_TEXT_MAX } from "./outbox";

export const SHOP_HEADER = "Shop news. All prices are provisional.";
const ITEM_NAME_MAX = 40;
const CHANNEL_ID = /^[CG][A-Z0-9]{8,20}$/;

export type ShopSnapshot = { id: string; name: string; baseOre: number; blurb: string; limited: boolean; active: boolean };
export type CatalogItem = { id: string; name: string; baseOre: number; blurb: string; limited?: boolean };
export type ShopChange = { from: string; name: string; oldOre: number; newOre: number; renamed: boolean; priced: boolean; described: boolean; limited: boolean | null };
export type ShopChanges = {
  added: { name: string; baseOre: number }[];
  retired: { name: string }[];
  changed: ShopChange[];
};

// What differs between a stored row and its catalog entry, or null when nothing a reader would care about does.
function diffItem(stored: ShopSnapshot, item: CatalogItem): ShopChange | null {
  const limitedNow = item.limited === true;
  const change: ShopChange = {
    from: stored.name,
    name: item.name,
    oldOre: stored.baseOre,
    newOre: item.baseOre,
    renamed: stored.name !== item.name,
    priced: stored.baseOre !== item.baseOre,
    described: stored.blurb !== item.blurb,
    limited: stored.limited === limitedNow ? null : limitedNow,
  };
  return change.renamed || change.priced || change.described || change.limited !== null ? change : null;
}

export function shopChanges(before: readonly ShopSnapshot[], catalog: readonly CatalogItem[], retiredIds: readonly string[]): ShopChanges {
  const result: ShopChanges = { added: [], retired: [], changed: [] };
  if (before.length === 0) return result;

  const storedById = new Map(before.map((row) => [row.id, row]));
  for (const item of catalog) {
    const stored = storedById.get(item.id);
    if (!stored) {
      result.added.push({ name: item.name, baseOre: item.baseOre });
      continue;
    }
    const change = diffItem(stored, item);
    if (change) result.changed.push(change);
  }

  const retiring = new Set(retiredIds);
  for (const row of before) {
    if (row.active && retiring.has(row.id)) result.retired.push({ name: row.name });
  }
  return result;
}

// Item names are free text, so they are flattened, clipped and stripped of Slack's mention and link brackets.
const itemName = (raw: string): string => postSafeText(raw, ITEM_NAME_MAX);

function describeChange(change: ShopChange): string {
  const notes: string[] = [];
  if (change.renamed) notes.push(`now called ${itemName(change.name)}`);
  if (change.priced) notes.push(`price was ${change.oldOre} Ore, now ${change.newOre} Ore`);
  if (change.described) notes.push("new description");
  if (change.limited === true) notes.push("now limited");
  if (change.limited === false) notes.push("no longer limited");
  return `Changed: ${itemName(change.from)} (${notes.join(", ")})`;
}

const leftOverLine = (count: number): string => `Not listed here: ${count} more.`;

// The longest run of whole lines that fits the outbox, leaving room to say how many were dropped.
function withinLimit(lines: readonly string[]): string {
  for (let shown = lines.length; shown > 0; shown -= 1) {
    const hidden = lines.length - shown;
    const parts = [SHOP_HEADER, ...lines.slice(0, shown)];
    if (hidden > 0) parts.push(leftOverLine(hidden));
    const text = parts.join("\n");
    if (text.length <= OUTBOX_TEXT_MAX) return text;
  }
  return `${SHOP_HEADER}\n${leftOverLine(lines.length)}`;
}

export function shopPostText(changes: ShopChanges): string | null {
  const lines = [
    ...changes.added.map((item) => `In the shop: ${itemName(item.name)} for ${item.baseOre} Ore`),
    ...changes.retired.map((item) => `Out of the shop: ${itemName(item.name)}`),
    ...changes.changed.map(describeChange),
  ];
  return lines.length > 0 ? withinLimit(lines) : null;
}

export function shopPostConfig(env: Record<string, string | undefined> = process.env): { channelId: string } | null {
  const channelId = env.LOADOUT_SHOP_CHANNEL_ID?.trim() ?? "";
  return env.LOADOUT_SHOP_POSTS === "on" && CHANNEL_ID.test(channelId) ? { channelId } : null;
}
