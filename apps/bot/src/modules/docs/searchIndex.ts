import type { DocsSource } from "../../contracts/docs";
import { buildBm25, rankIndexed, type Bm25Index, type IndexedSection, type RankedSection } from "./bm25";
import { vocabularyOf, type Vocabulary } from "./allowList";
import { splitSections } from "./sections";
import { synonymMap } from "./synonyms";

export type SearchIndex = {
  rows: readonly IndexedSection[];
  bm25: Bm25Index;
  titles: ReadonlyMap<string, string>;
  byPath: ReadonlyMap<string, readonly IndexedSection[]>;
  // Every word of the loaded Docs: the allow-list for what the bot may store about a question.
  vocabulary: Vocabulary;
};

// One index per docs source and version: the pages are parsed and the BM25 statistics computed once, and concurrent
// questions share the same pending build. A failed build is dropped so the next question retries.
const cache = new WeakMap<DocsSource, { version: string; index: Promise<SearchIndex> }>();

export async function buildSearchIndex(source: DocsSource): Promise<SearchIndex> {
  const version = await source.version();
  const hit = cache.get(source);
  if (hit && hit.version === version) return hit.index;
  const index = loadIndex(source);
  cache.set(source, { version, index });
  index.catch(() => { if (cache.get(source)?.index === index) cache.delete(source); });
  return index;
}

export function searchIndex(query: string, index: SearchIndex): RankedSection[] {
  return rankIndexed(query, index.bm25, synonymMap());
}

async function loadIndex(source: DocsSource): Promise<SearchIndex> {
  const pages = await source.pages();
  const groups = await Promise.all(pages.filter((page) => page.path.startsWith("/docs/") && !page.path.startsWith("/docs/plans/")).map(async (page) => {
    const text = await source.pageText(page.path);
    return text ? splitSections(page, text) : [];
  }));
  const rows = groups.flat();
  return { rows, bm25: buildBm25(rows), titles: titlesOf(rows), byPath: groupByPath(rows), vocabulary: vocabularyOf(rows) };
}

function titlesOf(rows: readonly IndexedSection[]): Map<string, string> {
  const titles = new Map<string, string>();
  for (const row of rows) if (!titles.has(row.section.path)) titles.set(row.section.path, row.title);
  return titles;
}

function groupByPath(rows: readonly IndexedSection[]): Map<string, IndexedSection[]> {
  const byPath = new Map<string, IndexedSection[]>();
  for (const row of rows) byPath.set(row.section.path, [...(byPath.get(row.section.path) ?? []), row]);
  return byPath;
}
