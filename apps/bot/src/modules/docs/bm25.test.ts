import { describe, expect, test } from "bun:test";
import { buildBm25, rankIndexed, rankSections, words, type IndexedSection } from "./bm25";
import { synonymMap } from "./synonyms";
import type { DocsSection } from "../../contracts/docs";

const sections: DocsSection[] = [
  { path: "/docs/progress", anchor: "levels", heading: "Levels", text: "Progression and approved hours determine levels." },
  { path: "/docs/pricing", anchor: "discounts", heading: "Discounts", text: "A level discount reduces a price." },
];

// The original ranking, kept here as the reference: document frequency recomputed per term by re-reading every row.
function referenceRank(query: string, rows: readonly IndexedSection[], synonyms: Record<string, readonly string[]>) {
  const terms = words(query);
  const queryWords = [...new Set([...terms, ...terms.flatMap((term) => synonyms[term] ?? [])])];
  if (!queryWords.length || !rows.length) return [];
  const average = rows.reduce((sum, row) => sum + words(row.section.text).length, 0) / rows.length || 1;
  const score = (row: IndexedSection) => {
    const bodyWords = words(row.section.text);
    const prominent = new Set(words(`${row.title} ${row.section.heading}`));
    return queryWords.reduce((sum, term) => {
      const tf = bodyWords.filter((word) => word === term).length + (prominent.has(term) ? 2 : 0);
      if (!tf) return sum;
      const df = rows.filter((other) => words(`${other.title} ${other.section.heading} ${other.section.text}`).includes(term)).length;
      const idf = Math.log(1 + (rows.length - df + 0.5) / (df + 0.5));
      return sum + idf * (tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * bodyWords.length / average)));
    }, 0);
  };
  return rows.map((row) => ({ section: row.section, score: score(row) })).filter((hit) => hit.score > 0).sort((a, b) => b.score - a.score).slice(0, 8);
}

function syntheticRows(count: number): IndexedSection[] {
  let seed = 7;
  const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed; };
  const vocabulary = Array.from({ length: 120 }, (_, index) => `word${index}`).concat(["ore", "hours", "level", "xp", "track", "era"]);
  return Array.from({ length: count }, (_, index) => ({
    title: `Page ${index % 7}`,
    section: { path: `/docs/page-${index % 7}`, anchor: `s${index}`, heading: `Heading ${vocabulary[next() % vocabulary.length]}`, text: Array.from({ length: 20 + (next() % 40) }, () => vocabulary[next() % vocabulary.length]).join(" ") },
  }));
}

describe("section retrieval", () => {
  test("ranks title and heading matches above body-only matches", () => {
    const hits = rankSections("levels", sections.map((section) => ({ section, title: section.path })), {});
    expect(hits[0]?.section.path).toBe("/docs/progress");
  });

  test("the precomputed index ranks exactly like the original per-term scan", () => {
    const rows = syntheticRows(60);
    for (const query of ["how many hours for level word3", "ore currency word10 word20", "track era xp", "nothing matches zzzz"]) {
      const expected = referenceRank(query, rows, synonymMap());
      const actual = rankIndexed(query, buildBm25(rows), synonymMap());
      expect(actual.map((hit) => hit.section.anchor)).toEqual(expected.map((hit) => hit.section.anchor));
      actual.forEach((hit, position) => expect(hit.score).toBeCloseTo(expected[position]?.score ?? 0, 9));
    }
  });

  test("ranks a question over 800 sections in well under 100 ms once the index exists", () => {
    const index = buildBm25(syntheticRows(800));
    rankIndexed("warm up", index, synonymMap());
    const started = performance.now();
    const hits = rankIndexed("how many hours of ore for level word5 word9 word77", index, synonymMap());
    const elapsed = performance.now() - started;
    expect(hits.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(100);
  });
});
