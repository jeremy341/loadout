import type { DocsSource, DocsSection } from "../../contracts/docs";
import { buildSearchIndex, searchIndex, type SearchIndex } from "./searchIndex";
import { rankSections } from "./bm25";
import { synonymMap } from "./synonyms";
import { conflictFor } from "./conflicts";
import type { Vocabulary } from "./allowList";

export type Retrieval = { sections: DocsSection[]; conflict: ReturnType<typeof conflictFor>; vocabulary: Vocabulary };

const TOP_SECTIONS = 4;
const PRE_FILTER_LIMIT = 20;
const CONFLICT_SECTION = /\b(?:eras?|duration|two weeks?|weeks?)\b/i;

export async function retrieve(source: DocsSource, question: string): Promise<Retrieval> {
  const index = await buildSearchIndex(source);
  const sections = await topSections(source, index, question);
  const conflict = conflictFor(question);
  for (const path of conflict?.pages ?? []) {
    const relevant = (index.byPath.get(path) ?? []).map((row) => row.section).find((section) => CONFLICT_SECTION.test(`${section.heading} ${section.text}`));
    if (relevant && !sections.some((section) => section.path === path)) sections.push(relevant);
  }
  return { sections, conflict, vocabulary: index.vocabulary };
}

// The source's own search narrows the candidates cheaply; only when it finds nothing is the whole index ranked.
async function topSections(source: DocsSource, index: SearchIndex, question: string): Promise<DocsSection[]> {
  const hits = await source.search(question, PRE_FILTER_LIMIT);
  const candidates = hits.map((hit) => ({ section: hit.section, title: index.titles.get(hit.section.path) ?? hit.section.path }));
  const fromCandidates = rankSections(question, candidates, synonymMap()).slice(0, TOP_SECTIONS).map((hit) => hit.section);
  if (fromCandidates.length) return fromCandidates;
  return searchIndex(question, index).slice(0, TOP_SECTIONS).map((hit) => hit.section);
}
