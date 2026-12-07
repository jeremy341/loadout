// Cheap word-level relevance for the cases where no model reads the sections: the pre-filter in the HTTP source, and the
// "model is off" fallback that may only quote a section when it really covers the question.
import type { DocsSection } from "../../contracts/docs";
import { words } from "./bm25";
import { synonymMap } from "./synonyms";

export { cutAtSentence, FALLBACK_MAX_CHARS, sentencesOf } from "./sentences";

// Question filler that carries no topic. Longer than text.ts's list on purpose: "how many", "tell me" and "need" match everything.
const STOP_WORDS = new Set([
  "a", "about", "after", "all", "am", "an", "and", "any", "are", "as", "at", "be", "been", "but", "by", "can", "could", "did", "do",
  "does", "for", "from", "get", "give", "got", "has", "have", "how", "i", "if", "in", "into", "is", "it", "its", "just", "know",
  "long", "many", "me", "more", "much", "my", "need", "needs", "no", "not", "of", "on", "one", "or", "our", "please", "so", "some",
  "tell", "than", "that", "the", "their", "them", "then", "there", "they", "this", "to", "up", "us", "was", "we", "what", "whats",
  "when", "where", "which", "who", "why", "will", "with", "would", "you", "your", "should", "take", "want", "wanna",
]);
const MIN_TERMS_MATCHED = 2;
const MIN_COVERAGE = 0.5;

export function isStopWord(word: string): boolean { return STOP_WORDS.has(word); }

// Plural-insensitive stem: "hours" and "hour" are the same word for matching. Not a language stemmer on purpose.
export function stem(word: string): string {
  if (word.length <= 3) return word;
  if (word.length > 4 && word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.endsWith("ss")) return word;
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

export function stemmedWords(text: string): Set<string> {
  return new Set(words(text).map(stem));
}

// The question's topic words, as groups: each group is a word and its synonyms, so "currency" is covered by a section about Ore.
export function topicTerms(question: string): string[][] {
  const synonyms = synonymMap();
  const seen = new Set<string>();
  const groups: string[][] = [];
  for (const word of words(question)) {
    if (STOP_WORDS.has(word) || seen.has(stem(word))) continue;
    seen.add(stem(word));
    groups.push([...new Set([word, ...(synonyms[word] ?? [])].map(stem))]);
  }
  return groups;
}

export type Coverage = { matched: number; total: number };

export function coverage(groups: readonly (readonly string[])[], present: ReadonlySet<string>): Coverage {
  return { matched: groups.filter((group) => group.some((term) => present.has(term))).length, total: groups.length };
}

export function coversQuestion(found: Coverage): boolean {
  return found.total > 0 && found.matched >= Math.min(MIN_TERMS_MATCHED, found.total) && found.matched / found.total >= MIN_COVERAGE;
}

// The first retrieved section that covers the question, or null when none does (the caller then says "not in the docs").
export function firstCoveringSection(question: string, sections: readonly DocsSection[]): DocsSection | null {
  const groups = topicTerms(question);
  return sections.find((section) => coversQuestion(coverage(groups, stemmedWords(`${section.heading} ${section.text}`)))) ?? null;
}
