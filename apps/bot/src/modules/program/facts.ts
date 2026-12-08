// Extracts published values from DocsSource and refreshes snapshots when the docs version changes or the TTL expires.
import type { DocsSource } from "../../contracts/docs";
import type { FactEntry, Facts, FactsProvider, PublishedFacts } from "../../contracts/facts";
import { FACT_SPECS, citationFor, sectionBody } from "./specs";
import { extractPrizeRows } from "./prize";

// baseOre is null for a row whose price cell is not one plain number of Ore (a range, an empty cell); it is never guessed.
export type PrizeFact = { name: string; baseOre: number | null; provisional: boolean };
type Snapshot = { version: string; entries: Map<string, FactEntry>; missing: string[] };
const FINAL_STATUSES: ReadonlySet<string | undefined> = new Set(["published", "final", "live"]);

// A page is draft unless its front matter says otherwise. The published-HTML source carries no front matter, so there the
// answer stays "draft" (fail closed): a value is shown as final only when the page text explicitly says "status: published".
export function isDraftPage(text: string | null): boolean {
  const status = /^status:\s*["']?([a-z-]+)/im.exec(text ?? "")?.[1]?.toLowerCase();
  return !FINAL_STATUSES.has(status);
}

function makeFacts(snapshot: Snapshot): Facts {
  const entries = snapshot.entries;
  const numbers = new Set([...entries.values()].flatMap((entry) => typeof entry.value === "number" ? [entry.value] : []));
  const discounts = new Set(["discount.lv15", "discount.lv20", "req.percent"].flatMap((key) => {
    const value = entries.get(key)?.value;
    return typeof value === "number" ? [value] : [];
  }));
  const published: PublishedFacts = { numbers, discounts };
  return { version: snapshot.version, get: (key) => entries.get(key), missing: () => [...snapshot.missing], published: () => published };
}

function parseNumber(raw: string | undefined): number {
  if (raw?.toLowerCase() === "one") return 1;
  return raw ? Number(raw.replaceAll(",", "")) : NaN;
}

async function extractSpecs(docs: DocsSource, entries: Map<string, FactEntry>, missing: string[]): Promise<void> {
  for (const spec of FACT_SPECS) {
    const body = await sectionBody(docs, spec);
    const raw = spec.pattern.exec(body)?.[1];
    const value = spec.textValue ? raw ?? "" : parseNumber(raw);
    if (typeof value === "string" ? !value : !Number.isFinite(value)) missing.push(spec.key);
    else entries.set(spec.key, { value, provisional: Boolean(spec.provisional) || isDraftPage(body), source: citationFor(spec) });
  }
}

async function extractPrizes(docs: DocsSource, entries: Map<string, FactEntry>, missing: string[]): Promise<void> {
  const [tables, text] = await Promise.all([docs.tables("/docs/prizes"), docs.pageText("/docs/prizes")]);
  const provisional = /working prize list|provisional prices/i.test(text ?? "") || isDraftPage(text);
  const rows = extractPrizeRows(tables, provisional);
  if (!rows.length) missing.push("prizes.catalog");
  for (const row of rows) {
    if (row.baseOre !== null) entries.set(`prize.${row.name.toLowerCase()}`, { value: row.baseOre, provisional: row.provisional, source: { title: row.name, path: "/docs/prizes", anchor: "catalog" } });
  }
}

export async function extractFacts(docs: DocsSource): Promise<Facts> {
  const version = await docs.version();
  const entries = new Map<string, FactEntry>();
  const missing: string[] = [];
  await extractSpecs(docs, entries, missing);
  await extractPrizes(docs, entries, missing);
  return makeFacts({ version, entries, missing });
}

export function createFactsProvider(options: { docs: DocsSource; ttlMs?: number; now?: () => number }): FactsProvider {
  const ttl = options.ttlMs ?? 60_000;
  const now = options.now ?? Date.now;
  let cached: Facts | null = null;
  let expiresAt = 0;
  let inFlight: Promise<Facts> | null = null;

  async function refresh(): Promise<Facts> {
    const version = await options.docs.version();
    if (cached && now() < expiresAt) {
      if (version === cached.version) return cached;
    }
    cached = await extractFacts(options.docs);
    expiresAt = now() + ttl;
    return cached;
  }

  return {
    // Concurrent callers share one extraction; the next call after it settles starts a fresh check.
    current() {
      inFlight ??= refresh().finally(() => { inFlight = null; });
      return inFlight;
    },
  };
}
