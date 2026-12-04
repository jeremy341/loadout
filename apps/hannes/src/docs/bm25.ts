// BM25 over the MiniSearch index LOADOUT publishes at /docs/search-index.json.
//
// WHY THIS IS HAND-ROLLED. `MiniSearch.loadJSON` would be three lines, but it
// only works if the tokenizer, processTerm and field options at query time are
// byte-identical to the ones that built the file. A mismatch does not throw —
// it silently returns zero results, and a help bot that quietly finds nothing
// looks exactly like a help bot whose docs are empty. Implementing retrieval
// directly makes a failure visible and, more importantly, testable without
// network or a database.
//
// Everything here is pure: no fetch, no SQL, no Slack. That is deliberate —
// SPEC §9 criterion 11 asks for retrieval tests that run anywhere.

export interface StoredField {
  title: string;
  heading: string;
  snippet: string;
  url: string;
}

/** One retrievable unit: a page root or a `#anchor` section. SPEC §5.1. */
export interface DocSection {
  id: number;
  url: string;
  title: string;
  heading: string;
  snippet: string;
  /** Page slug without the origin or anchor, e.g. "progress". */
  page: string;
  /** Anchor without "#", or "" for a page root. */
  anchor: string;
  score: number;
}

interface RawIndex {
  documentCount: number;
  documentIds: Record<string, string>;
  fieldIds: Record<string, number>;
  fieldLength: Record<string, number[]>;
  averageFieldLength: number[];
  storedFields: Record<string, StoredField>;
  /** Array of [term, { fieldId: { docId: tf } }] pairs — not an object. */
  index: [string, Record<string, Record<string, number>>][];
  serializationVersion: number;
}

export interface ParsedIndex {
  /** term -> fieldId -> docId -> term frequency */
  termMap: Map<string, Map<number, Map<number, number>>>;
  /** docId -> [titleLen, headingLen, textLen] */
  fieldLength: Map<number, number[]>;
  stored: Map<number, StoredField>;
  urlOf: Map<number, string>;
  /** docId by "url" (exact, including any anchor). */
  byUrl: Map<string, number>;
  documentCount: number;
  avgFieldLength: number[];
  /** title=0, heading=1, text=2 */
  fieldIds: Record<string, number>;
  pageCount: number;
}

export class IndexError extends Error {}

/**
 * Parse and sanity-check. Fails loudly on a shape mismatch — a silently empty
 * corpus is the exact failure mode we are avoiding.
 */
export function parseIndex(payload: unknown): ParsedIndex {
  const raw = (payload as { index?: RawIndex })?.index;
  if (!raw || typeof raw !== "object") throw new IndexError("search-index.json: missing `index` object");
  if (raw.serializationVersion !== 2) {
    throw new IndexError(`search-index.json: expected serializationVersion 2, got ${raw.serializationVersion}`);
  }

  const fieldIds = raw.fieldIds ?? {};
  const names = Object.keys(fieldIds).sort().join(",");
  if (names !== "heading,text,title") {
    throw new IndexError(`search-index.json: expected fields heading,text,title, got ${names || "(none)"}`);
  }
  if (!Array.isArray(raw.averageFieldLength) || raw.averageFieldLength.length !== 3) {
    throw new IndexError("search-index.json: averageFieldLength must have 3 entries");
  }
  const documentIds = raw.documentIds ?? {};
  if (raw.documentCount !== Object.keys(documentIds).length) {
    throw new IndexError(
      `search-index.json: documentCount ${raw.documentCount} != ${Object.keys(documentIds).length} documentIds`,
    );
  }

  const termMap = new Map<string, Map<number, Map<number, number>>>();
  const entries = raw.index;
  if (!Array.isArray(entries)) throw new IndexError("search-index.json: `index.index` is not an array of pairs");

  for (const pair of entries) {
    if (!Array.isArray(pair) || pair.length !== 2) continue;
    const [term, postings] = pair;
    if (typeof term !== "string" || typeof postings !== "object" || postings === null) continue;
    let perField = termMap.get(term);
    if (!perField) {
      perField = new Map();
      termMap.set(term, perField);
    }
    for (const [fieldKey, byDoc] of Object.entries(postings)) {
      const fieldId = Number(fieldKey);
      if (!Number.isFinite(fieldId)) continue;
      let perDoc = perField.get(fieldId);
      if (!perDoc) {
        perDoc = new Map();
        perField.set(fieldId, perDoc);
      }
      for (const [docKey, tf] of Object.entries(byDoc ?? {})) {
        const docId = Number(docKey);
        if (Number.isFinite(docId)) perDoc.set(docId, Number(tf) || 1);
      }
    }
  }

  const stored = new Map<number, StoredField>();
  const urlOf = new Map<number, string>();
  const byUrl = new Map<string, number>();
  const fieldLength = new Map<number, number[]>();
  const pages = new Set<string>();

  for (const [key, url] of Object.entries(documentIds)) {
    const id = Number(key);
    if (!Number.isFinite(id)) continue;
    if (typeof url !== "string" || !url.startsWith("/docs/")) {
      throw new IndexError(`search-index.json: document ${id} has a non-doc url ${JSON.stringify(url)}`);
    }
    const sf = raw.storedFields?.[key];
    if (!sf || sf.url !== url) {
      throw new IndexError(`search-index.json: storedFields[${id}].url does not match documentIds[${id}]`);
    }
    urlOf.set(id, url);
    byUrl.set(url, id);
    stored.set(id, {
      title: sf.title ?? "",
      heading: sf.heading ?? "",
      snippet: sf.snippet ?? "",
      url,
    });
    fieldLength.set(id, raw.fieldLength?.[key] ?? [0, 0, 0]);
    pages.add(pageOf(url));
  }

  return {
    termMap,
    fieldLength,
    stored,
    urlOf,
    byUrl,
    documentCount: raw.documentCount,
    avgFieldLength: raw.averageFieldLength.map(Number),
    fieldIds,
    pageCount: pages.size,
  };
}

/** "/docs/progress#levels" -> "progress" */
export function pageOf(url: string): string {
  return url.replace(/^\/docs\/?/, "").split("#")[0].replace(/\/+$/, "");
}

/** "/docs/progress#levels" -> "levels" ("" for a page root) */
export function anchorOf(url: string): string {
  const i = url.indexOf("#");
  return i === -1 ? "" : url.slice(i + 1);
}

/**
 * The index normalises by lowercasing and splitting on non-alphanumerics, with
 * NO stemming and NO stopword removal. Query-side must match that exactly or
 * indexed terms get missed.
 */
export function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const K1 = 1.2;
const B = 0.75;
/** Field weights. A title hit is worth three times a body hit. */
const WEIGHTS = { title: 3.0, heading: 2.0, text: 1.0 } as const;

export interface SearchOptions {
  /** extra terms to OR in, see src/ai/synonyms.ts */
  expand?: string[];
  limit?: number;
}

export function bm25(index: ParsedIndex, query: string, opts: SearchOptions = {}): DocSection[] {
  const terms = new Set(tokenize(query));
  for (const t of opts.expand ?? []) for (const x of tokenize(t)) terms.add(x);
  if (!terms.size) return [];

  const N = index.documentCount;
  const scores = new Map<number, number>();
  const titleId = index.fieldIds.title;
  const headingId = index.fieldIds.heading;
  const textId = index.fieldIds.text;

  for (const term of terms) {
    const perField = index.termMap.get(term);
    if (!perField) continue;

    // df counts a document once no matter how many fields it appears in.
    const docs = new Set<number>();
    for (const byDoc of perField.values()) for (const id of byDoc.keys()) docs.add(id);
    const df = docs.size;
    const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));

    const add = (fieldId: number, weight: number) => {
      const byDoc = perField.get(fieldId);
      if (!byDoc) return;
      const avg = index.avgFieldLength[fieldId] ?? 1;
      for (const [docId, tf] of byDoc) {
        const len = index.fieldLength.get(docId)?.[fieldId] ?? avg;
        const norm = (tf * (K1 + 1)) / (tf + K1 * (1 - B + (B * len) / (avg || 1)));
        scores.set(docId, (scores.get(docId) ?? 0) + weight * idf * norm);
      }
    };
    add(titleId, WEIGHTS.title);
    add(headingId, WEIGHTS.heading);
    add(textId, WEIGHTS.text);
  }

  const out: DocSection[] = [];
  for (const [id, score] of scores) {
    const sf = index.stored.get(id);
    if (!sf) continue;
    out.push({
      id,
      url: sf.url,
      title: sf.title,
      heading: sf.heading,
      snippet: sf.snippet,
      page: pageOf(sf.url),
      anchor: anchorOf(sf.url),
      score,
    });
  }
  out.sort((a, b) => b.score - a.score || a.url.localeCompare(b.url));
  return opts.limit ? out.slice(0, opts.limit) : out;
}

/** Does the index contain this term at all? Used to detect a tokenizer mismatch. */
export function coverage(index: ParsedIndex, query: string): number {
  const terms = tokenize(query);
  if (!terms.length) return 0;
  const hit = terms.filter((t) => index.termMap.has(t)).length;
  return hit / terms.length;
}
