// The facts table (SPEC §6.1).
//
// HARD RULE: no program number is hardcoded in Hannes. Every number a calculator
// uses is extracted from the live docs corpus at refresh time, and every
// calculator output carries the citation for the section it came from. That is
// what keeps Hannes correct when the docs change — and it is the concrete
// advantage over pinning rules in a JSON file, which is what the other LOADOUT
// bot does and exactly how it came to disagree with the site on the currency
// name, the level cap and the Requisition levels.
//
// Extraction is anchored to the QUOTED PHRASE, never to a bare number, so that
// "10" in an unrelated sentence is never picked up. If a phrase is not found the
// fact is `available: false` and the calculator must say so rather than fall
// back to a constant.

import { getSectionBody } from "../docs/store.js";
import { extractTableRows } from "../docs/html.js";
import { readPageHtml } from "../docs/store.js";
import { sql } from "../db/client.js";
import { getIndexMeta } from "../docs/store.js";

export type FactValue = number | number[] | PrizeRow[] | null;

export interface FactSpec {
  key: string;
  /** section URL the number must be found in */
  url: string;
  /** anchored phrase; capture group `n` holds the value */
  phrase: RegExp;
  group?: number;
  kind?: "number" | "list" | "percent";
  /** documented value, for the drift test ONLY — never used at runtime */
  reference: string;
}

const WORD_NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12,
};

function numeric(token: string): number | null {
  const t = token.trim().toLowerCase();
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  return WORD_NUM[t] ?? null;
}

/** Number parsing that tolerates "1,000" and an inline bold marker. */
function cleanNumber(s: string): number {
  return Number(s.replace(/[,\s]/g, "").replace(/\*/g, ""));
}

export const FACT_SPECS: FactSpec[] = [
  { key: "ore.per_hour", url: "/docs/progress#work", phrase: /Every approved hour earns\s*\**\s*(\d+)\s*\**\s*Ore/i, reference: "10" },
  { key: "xp.per_hour", url: "/docs/progress#xp", phrase: /Each approved hour gives\s*\**\s*(\d+)\s*\**\s*Track\s*XP/i, reference: "10" },
  { key: "levels.max", url: "/docs/progress#levels", phrase: /Each track has\s*\**\s*(\d+)\s*\**\s*lifetime levels/i, reference: "20" },
  { key: "levels.hours.15", url: "/docs/progress#levels", phrase: /LV\.?15\b[^.\d]{0,60}?(\d{2,4})\s*(?:approved\s+)?hours/i, reference: "178" },
  { key: "levels.hours.18", url: "/docs/progress#levels", phrase: /LV\.?18\b[^.\d]{0,60}?(\d{2,4})\s*(?:approved\s+)?hours/i, reference: "236" },
  { key: "levels.hours.20", url: "/docs/progress#levels", phrase: /LV\.?20\b[^.\d]{0,60}?(\d{2,4})\s*(?:approved\s+)?hours/i, reference: "275" },
  { key: "levels.hours.15.two_tracks", url: "/docs/progress#levels", phrase: /LV\.15 in both is a target of about\s*\**\s*(\d{2,4})\s*\**\s*hours/i, reference: "356" },
  { key: "discount.lv15", url: "/docs/progress#levels", phrase: /reaching\s*\**\s*(\d{1,2})%\s*\**\s*at\s*LV\.?15/i, reference: "15%" },
  { key: "discount.lv20", url: "/docs/progress#levels", phrase: /(?:and\s*)?\**\s*(\d{1,2})%\s*\**\s*at\s*LV\.?20/i, reference: "20%" },
  { key: "req.levels", url: "/docs/requisitions#how-you-earn-one", phrase: /((?:LV\.?\d+\s*,?\s*(?:and\s+)?){3,}LV\.?\d+)/i, kind: "list", reference: "5,8,11,15,18,20" },
  { key: "req.count_per_track", url: "/docs/requisitions#how-you-earn-one", phrase: /that'?s\s+\**\s*(six|\d+)\s*\**\s*per\s*track/i, reference: "6" },
  { key: "req.percent", url: "/docs/requisitions#what-one-does", phrase: /(?:takes|takes off|gives)\s*(?:another\s*)?\**\s*(\d{1,2})%\s*\**\s*of the item/i, reference: "10%" },
  { key: "req.min_base_ore", url: "/docs/requisitions#what-one-does", phrase: /(?:base price must be|must be)\s*\**\s*(\d{2,5})\s*\**\s*Ore or more/i, reference: "400" },
  { key: "cap.field_only", url: "/docs/pricing#how-a-price-is-worked-out", phrase: /(\d{1,2})%\s*with only a Field Requisition/i, reference: "30%" },
  { key: "cap.with_general", url: "/docs/pricing#how-a-price-is-worked-out", phrase: /above\s*\**\s*(\d{1,2})%\s*\**\s*of the base price with a General Requisition/i, reference: "40%" },
  { key: "era.bonus_percent", url: "/docs/eras#bonus", phrase: /earns\s*\**\s*(\d{1,2})%\s*\**\s*extra Ore/i, reference: "10%" },
  { key: "era.points_per_hour", url: "/docs/eras#shared", phrase: /One approved hour adds\s*\**\s*(one|\d+)\s*\**\s*point/i, reference: "1" },
  { key: "ship.resubmit_min_hours", url: "/docs/shipping#versions", phrase: /at least\s*\**\s*(five|\d+)\s*\**\s*new approved hours/i, reference: "5" },
  { key: "journal.hours_per_entry", url: "/docs/tracking#tracked-journaled-and-approved-work", phrase: /journal entr\w+ for every\s*\**\s*(eight|\d+)\s*\**\s*hours/i, reference: "8" },
  { key: "apple.multiplier", url: "/docs/prizes#laptops", phrase: /(\d+\.\d+)\s*times what another computer costs/i, reference: "1.25" },
];

export interface PrizeRow {
  name: string;
  baseOre: number;
}

export interface Facts {
  values: Map<string, { value: FactValue; available: boolean; url: string }>;
  catalog: PrizeRow[];
  indexHash: string;
  extractedAt: number;
}

let cached: Facts | null = null;
let inflight: Promise<Facts> | null = null;

/**
 * Extract every fact. `sectionBody` is injectable so the extractor can be unit
 * tested against recorded text with no network and no database (SPEC §9 c.11).
 */
export async function extractFacts(
  fetchBody: (url: string) => Promise<string> = defaultBody,
  fetchHtml: (slug: string) => Promise<string | null> = (s) => readPageHtml(s),
): Promise<Facts> {
  const values = new Map<string, { value: FactValue; available: boolean; url: string }>();
  const bodies = new Map<string, string>();

  for (const spec of FACT_SPECS) {
    const key = spec.key;
    if (!bodies.has(spec.url)) bodies.set(spec.url, await fetchBody(spec.url));
    const body = bodies.get(spec.url) ?? "";
    const m = spec.phrase.exec(body);
    if (!m) {
      values.set(key, { value: null, available: false, url: spec.url });
      continue;
    }
    const captured = (m[spec.group ?? 1] ?? "").trim();
    if (spec.kind === "list") {
      const list = [...captured.matchAll(/LV\.?(\d+)/gi)].map((x) => Number(x[1]));
      values.set(key, {
        value: list.length ? list : null,
        available: list.length > 0,
        url: spec.url,
      });
      continue;
    }
    const n = spec.kind === "number" || /,/.test(captured) ? cleanNumber(captured) : (numeric(captured) ?? cleanNumber(captured));
    if (!Number.isFinite(n) || n <= 0) {
      values.set(key, { value: null, available: false, url: spec.url });
      continue;
    }
    values.set(key, { value: spec.kind === "percent" ? n / 100 : n, available: true, url: spec.url });
  }

  // Percent keys are stored as fractions, which reads better in the calculators.
  for (const k of ["discount.lv15", "discount.lv20", "req.percent", "cap.field_only", "cap.with_general", "era.bonus_percent"]) {
    const hit = values.get(k);
    if (hit?.available && typeof hit.value === "number" && hit.value > 1) {
      values.set(k, { ...hit, value: hit.value / 100 });
    }
  }

  const catalog = await extractCatalog(fetchHtml);
  return { values, catalog, indexHash: getIndexMeta().hash, extractedAt: Date.now() };
}

/**
 * The prize catalog comes from the table markup, not from flattened text.
 * Tag-stripping glues cells together (`−100before` is literally an indexed term),
 * so the row/column structure only survives if it is read out of the HTML.
 */
async function extractCatalog(fetchHtml: (slug: string) => Promise<string | null>): Promise<PrizeRow[]> {
  const html = await fetchHtml("prizes");
  if (!html) return [];
  const rows = extractTableRows(html, "Base price");
  const out: PrizeRow[] = [];
  for (const cells of rows) {
    if (cells.length < 2) continue;
    const name = cells[0].replace(/\s+/g, " ").trim();
    const priceCell = cells.find((c) => /[\d,]+\s*(Ore)?/i.test(c) && c !== name);
    if (!name || !priceCell) continue;
    const ore = cleanNumber(priceCell.match(/([\d,]+)/)?.[1] ?? "");
    if (!Number.isFinite(ore) || ore <= 0) continue;
    if (/^prize$|^ore$/i.test(name)) continue; // header row
    out.push({ name, baseOre: ore });
  }
  return out;
}

async function defaultBody(url: string): Promise<string> {
  const { body } = await getSectionBody(url);
  return body;
}

let override: Facts | null = null;

/**
 * Test seam: pin a fact table so a calculator can be asserted without the network.
 *
 * Not a production path. `loadFacts` returns this verbatim when set, which is the only way to test
 * "what does /hannes-price say when the docs publish LV.15 at 178 hours" against a *recorded* value
 * rather than a live site — and a unit test that depends on a remote page changes its own result
 * whenever somebody edits the docs.
 */
export function _setFactsForTests(f: Facts | null): void {
  override = f;
}

/** Load facts for the current index, at most once per index hash. */
export async function loadFacts(force = false): Promise<Facts> {
  if (override) return override;
  const hash = getIndexMeta().hash;
  if (!force && cached && cached.indexHash === hash && hash !== "") return cached;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const f = await extractFacts();
      cached = f;
      recordFactAvailability(f).catch(() => {});
      return f;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Number or null. Callers must render the "not published" line on null. */
export function factNumber(f: Facts, key: string): number | null {
  const hit = f.values.get(key);
  if (!hit?.available || typeof hit.value !== "number") return null;
  return hit.value;
}

export function factList(f: Facts, key: string): number[] | null {
  const hit = f.values.get(key);
  if (!hit?.available || !Array.isArray(hit.value)) return null;
  return hit.value as number[];
}

export function factUrl(f: Facts, key: string): string {
  return f.values.get(key)?.url ?? "";
}

export function unavailableKeys(f: Facts): string[] {
  return [...f.values.entries()].filter(([, v]) => !v.available).map(([k]) => k);
}

async function recordFactAvailability(f: Facts): Promise<void> {
  if (!process.env.DATABASE_URL || !f.indexHash) return;
  try {
    for (const [key, v] of f.values) {
      await sql.unsafe(
        `insert into hannes_docs_facts (fact_key, index_hash, value, source_url, extracted_at)
         values ($1,$2,$3::jsonb,$4,now())
         on conflict (fact_key, index_hash) do update
           set value = excluded.value, source_url = excluded.source_url, extracted_at = now()`,
        [key, f.indexHash, JSON.stringify(v.value), v.url],
      );
    }
  } catch {
    /* observability only */
  }
}

export function _resetFactsForTests(): void {
  cached = null;
  inflight = null;
  override = null;
}
