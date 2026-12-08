import type { DocsSection } from "../../contracts/docs";

export type IndexedSection = { section: DocsSection; title: string };
export type RankedSection = { section: DocsSection; score: number };
export type Synonyms = Record<string, readonly string[]>;

// Everything the ranking needs, computed once per set of rows: term frequencies, lengths and document frequencies.
// Ranking a question then only walks the postings of its own terms, so it no longer re-reads every section per term.
export type Bm25Index = {
  rows: readonly IndexedSection[];
  bodies: readonly Map<string, number>[];
  lengths: readonly number[];
  prominent: readonly Set<string>[];
  postings: ReadonlyMap<string, readonly number[]>;
  average: number;
};

const K1 = 1.2;
const B = 0.75;
const MAX_RESULTS = 8;
const WORD = /[\p{L}\p{N}]+/gu;

export function words(text: string): string[] {
  return (text.toLocaleLowerCase().match(WORD) ?? []).filter((word) => word.length > 1);
}

export function buildBm25(rows: readonly IndexedSection[]): Bm25Index {
  const bodies: Map<string, number>[] = [];
  const lengths: number[] = [];
  const prominent: Set<string>[] = [];
  const postings = new Map<string, number[]>();
  rows.forEach((row, index) => {
    const bodyWords = words(row.section.text);
    const body = frequencies(bodyWords);
    const heading = new Set(words(`${row.title} ${row.section.heading}`));
    bodies.push(body);
    lengths.push(bodyWords.length);
    prominent.push(heading);
    for (const term of new Set([...body.keys(), ...heading])) addPosting(postings, term, index);
  });
  const average = lengths.reduce((sum, length) => sum + length, 0) / rows.length || 1;
  return { rows, bodies, lengths, prominent, postings, average };
}

export function rankIndexed(query: string, index: Bm25Index, synonyms: Synonyms): RankedSection[] {
  const queryWords = [...new Set(expandedWords(query, synonyms))];
  if (!queryWords.length || !index.rows.length) return [];
  const scores = new Float64Array(index.rows.length);
  for (const term of queryWords) addTermScores(scores, term, index);
  const hits: RankedSection[] = [];
  index.rows.forEach((row, position) => { if ((scores[position] ?? 0) > 0) hits.push({ section: row.section, score: scores[position] ?? 0 }); });
  return hits.sort((a, b) => b.score - a.score).slice(0, MAX_RESULTS);
}

export function rankSections(query: string, rows: readonly IndexedSection[], synonyms: Synonyms): RankedSection[] {
  return rankIndexed(query, buildBm25(rows), synonyms);
}

function expandedWords(query: string, synonyms: Synonyms): string[] {
  const terms = words(query);
  return [...terms, ...terms.flatMap((term) => synonyms[term] ?? [])];
}

function addTermScores(scores: Float64Array, term: string, index: Bm25Index): void {
  const matches = index.postings.get(term);
  if (!matches) return;
  const idf = Math.log(1 + (index.rows.length - matches.length + 0.5) / (matches.length + 0.5));
  for (const position of matches) {
    const tf = (index.bodies[position]?.get(term) ?? 0) + (index.prominent[position]?.has(term) ? 2 : 0);
    const norm = tf * (K1 + 1) / (tf + K1 * (1 - B + B * (index.lengths[position] ?? 0) / index.average));
    scores[position] = (scores[position] ?? 0) + idf * norm;
  }
}

function addPosting(postings: Map<string, number[]>, term: string, index: number): void {
  const list = postings.get(term);
  if (list) list.push(index);
  else postings.set(term, [index]);
}

function frequencies(list: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of list) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}
