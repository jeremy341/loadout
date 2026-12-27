// The rules for items staff add, edit or upload. Pure (no database, no Next), so each one is unit tested; the writes are in
// shop-admin-data.ts.
import { TRACKS, type Track } from "./progress";

export const ITEM_NAME_MAX = 60;
export const ITEM_KIND_MAX = 40;
export const ITEM_BLURB_MAX = 300;
export const ITEM_PRICE_MAX = 100_000;
export const ITEM_STOCK_MAX = 100_000;
export const CSV_ROWS_MAX = 200;
export const CSV_BYTES_MAX = 100_000;

export type Delivery = "parcel" | "digital";

export type ItemInput = { name: string; kind: string; blurb: string; tracks: Track[]; delivery: Delivery; limited: boolean; baseOre: number };

export type RawItem = { name?: unknown; kind?: unknown; blurb?: unknown; tracks?: unknown; delivery?: unknown; limited?: unknown; baseOre?: unknown };

export type ItemCheck = { ok: true; value: ItemInput } | { ok: false; message: string };

const text = (value: unknown): string => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");

// A whole number from text or a number, or null.
export function wholeNumber(value: unknown, max: number): number | null {
  const raw = typeof value === "number" ? String(value) : text(value);
  if (!/^\d+$/.test(raw)) return null;
  const number = Number(raw);
  return number <= max ? number : null;
}

export function checkItem(raw: RawItem): ItemCheck {
  const name = text(raw.name);
  const kind = text(raw.kind);
  const blurb = text(raw.blurb);
  if (!name || name.length > ITEM_NAME_MAX) return { ok: false, message: `Give the item a name of up to ${ITEM_NAME_MAX} characters.` };
  if (!kind || kind.length > ITEM_KIND_MAX) return { ok: false, message: `Give the item a kind of up to ${ITEM_KIND_MAX} characters.` };
  if (blurb.length > ITEM_BLURB_MAX) return { ok: false, message: `Keep the description under ${ITEM_BLURB_MAX} characters.` };
  const baseOre = wholeNumber(raw.baseOre, ITEM_PRICE_MAX);
  // Nothing is free: an item at 0 Ore would be shown to builders and then refused at checkout (shop-rules.ts priceOrder).
  if (baseOre === null || baseOre === 0) return { ok: false, message: `Enter a price in whole Ore, from 1 to ${ITEM_PRICE_MAX.toLocaleString("en-GB")}.` };
  const named = Array.isArray(raw.tracks) ? raw.tracks.map(text).filter(Boolean) : [];
  const tracks = TRACKS.filter((track) => named.some((value) => value.toLowerCase() === track.toLowerCase()));
  if (tracks.length !== new Set(named.map((value) => value.toLowerCase())).size) return { ok: false, message: `Tracks are ${TRACKS.join(", ")}.` };
  const delivery = text(raw.delivery).toLowerCase() || "parcel";
  if (delivery !== "parcel" && delivery !== "digital") return { ok: false, message: "Delivery is parcel or digital." };
  return { ok: true, value: { name, kind, blurb, tracks: [...tracks], delivery, limited: raw.limited === true, baseOre } };
}

// The id of a staff-made item: the name as a slug plus a few random characters, so it can never take a catalogue file id.
export function newItemId(name: string, random: string = crypto.randomUUID().slice(0, 6)): string {
  const slug = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${slug || "item"}-${random}`;
}

// Quoted fields, doubled quotes and commas or line breaks inside quotes.
function csvCells(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      rows.push([...row, field]);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) rows.push([...row, field]);
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

export type CsvItem = ItemInput & { line: number; stock: number | null };

export type CsvCheck = { ok: true; items: CsvItem[]; ignored: string[] } | { ok: false; errors: string[] };

const CSV_COLUMNS = ["name", "price", "description", "kind", "tracks", "delivery", "stock", "limited"] as const;
const CSV_KIND_DEFAULT = "Other";

// A header row, then one item a line. name and price are required; description, kind, tracks (separated by ;), delivery, stock and
// limited (yes or no) are optional. Any other column is named back as ignored. One bad line refuses the whole file, with its number.
export function parseShopCsv(source: string): CsvCheck {
  if (source.length > CSV_BYTES_MAX) return { ok: false, errors: ["The file is too large."] };
  const [head, ...body] = csvCells(source.replace(/^\uFEFF/, ""));
  const header = (head ?? []).map((cell) => cell.trim().toLowerCase());
  const at = (column: string) => header.indexOf(column);
  if (at("name") < 0 || at("price") < 0) return { ok: false, errors: ['The first line must name the columns, with at least "name" and "price".'] };
  if (body.length === 0) return { ok: false, errors: ["There are no items under the column names."] };
  if (body.length > CSV_ROWS_MAX) return { ok: false, errors: [`Upload at most ${CSV_ROWS_MAX} items at a time.`] };

  const items: CsvItem[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  body.forEach((cells, index) => {
    const line = index + 2;
    const cell = (column: (typeof CSV_COLUMNS)[number]) => (at(column) < 0 ? "" : (cells[at(column)] ?? "").trim());
    const checked = checkItem({
      name: cell("name"),
      kind: cell("kind") || CSV_KIND_DEFAULT,
      blurb: cell("description"),
      tracks: cell("tracks").split(";"),
      delivery: cell("delivery"),
      limited: ["yes", "true", "1"].includes(cell("limited").toLowerCase()),
      baseOre: cell("price"),
    });
    const stock = cell("stock") === "" ? null : wholeNumber(cell("stock"), ITEM_STOCK_MAX);
    if (!checked.ok) errors.push(`Line ${line}: ${checked.message}`);
    else if (cell("stock") !== "" && stock === null) errors.push(`Line ${line}: stock is a whole number.`);
    else if (seen.has(checked.value.name.toLowerCase())) errors.push(`Line ${line}: ${checked.value.name} is in the file twice.`);
    else {
      seen.add(checked.value.name.toLowerCase());
      items.push({ ...checked.value, line, stock });
    }
  });
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 10) };
  return { ok: true, items, ignored: header.filter((column) => column && !(CSV_COLUMNS as readonly string[]).includes(column)) };
}
