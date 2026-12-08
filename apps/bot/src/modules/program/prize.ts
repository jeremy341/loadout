// Reads prize records from structured Docs tables and looks them up by name. Anything that is not one plain price fails closed.
import type { DocsTable } from "../../contracts/docs";
import type { PrizeFact } from "./facts";

// A cell is a price only when the whole cell is one number of Ore, for example "1,020 Ore" or "**30 Ore**".
// Ranges ("1,200–1,500 Ore"), "from 80 Ore", empty numbers and zero are not prices.
const PRICE_CELL = /^\*{0,2}\s*(\d{1,3}(?:,\d{3})+|\d+)\s*Ore\s*\*{0,2}$/i;
const MAX_LISTED_NAMES = 8;

export function parsePriceCell(cell: string | undefined): number | null {
  const amount = PRICE_CELL.exec((cell ?? "").trim())?.[1];
  const value = amount ? Number(amount.replaceAll(",", "")) : NaN;
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

// Rows with a name but no single readable price are kept with baseOre null, so a lookup can say so instead of skipping them.
export function extractPrizeRows(tables: readonly DocsTable[], provisional: boolean): PrizeFact[] {
  const table = tables.find((candidate) => candidate.header.some((cell) => /prize/i.test(cell)) && candidate.header.some((cell) => /base price/i.test(cell)));
  if (!table) return [];
  const nameIndex = table.header.findIndex((cell) => /prize/i.test(cell));
  const priceIndex = table.header.findIndex((cell) => /base price/i.test(cell));
  return table.rows.flatMap((row) => {
    const name = row[nameIndex]?.trim();
    return name ? [{ name, baseOre: parsePriceCell(row[priceIndex]), provisional }] : [];
  });
}

export type PrizeLookup =
  | { status: "found"; prize: PrizeFact & { baseOre: number } }
  | { status: "unpriced"; name: string }
  | { status: "ambiguous"; names: string[]; more: number }
  | { status: "none" };

function resolve(matches: readonly PrizeFact[]): PrizeLookup {
  const [only] = matches;
  if (matches.length === 0 || !only) return { status: "none" };
  if (matches.length > 1) return { status: "ambiguous", names: matches.slice(0, MAX_LISTED_NAMES).map((item) => item.name), more: Math.max(0, matches.length - MAX_LISTED_NAMES) };
  return only.baseOre === null ? { status: "unpriced", name: only.name } : { status: "found", prize: { ...only, baseOre: only.baseOre } };
}

// An exact name (ignoring case) wins over longer names that merely contain the query. Several partial matches are listed, never guessed.
export function findPrizePrice(prizes: readonly PrizeFact[], query: string): PrizeLookup {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return { status: "none" };
  const exact = prizes.filter((prize) => prize.name.toLowerCase() === wanted);
  if (exact.length) return resolve(exact);
  return resolve(prizes.filter((prize) => prize.name.toLowerCase().includes(wanted)));
}
