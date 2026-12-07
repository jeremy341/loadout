// A cached answer may be reused for a new question only if the two questions agree on every number and every programme noun,
// and the longer the question the closer the wording must be: one changed word in twenty still looks 80% alike.
import { stem } from "./relevance";
import { normaliseQuestion } from "./text";

const ENTITIES = new Set([
  "tool", "system", "compute", "hardware", "research", "originality", "technical", "depth", "execution", "documentation", "ore", "xp", "era",
  "level", "lv", "requisition", "general", "field", "hour", "percent", "discount", "prize", "track", "ship", "stock",
]);
const NUMBER_WORDS = new Set([
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen",
  "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety", "hundred", "thousand",
]);
const SHORT_WORDS = 6;
const LONG_WORDS = 12;
const MIN_SHORT = 0.8;
const MIN_MEDIUM = 0.88;
const MIN_LONG = 0.92;

function wordsOf(question: string): string[] {
  return normaliseQuestion(question).split(" ").filter(Boolean);
}

function numericTokens(question: string): Set<string> {
  return new Set(wordsOf(question).filter((word) => /\d/.test(word) || NUMBER_WORDS.has(word)));
}

function entityWords(question: string): Set<string> {
  return new Set(wordsOf(question).map(stem).filter((word) => ENTITIES.has(word)));
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((item) => b.has(item));
}

export function sameFacts(a: string, b: string): boolean {
  return sameSet(numericTokens(a), numericTokens(b)) && sameSet(entityWords(a), entityWords(b));
}

export function minOverlapFor(question: string): number {
  const count = wordsOf(question).length;
  if (count > LONG_WORDS) return MIN_LONG;
  return count > SHORT_WORDS ? MIN_MEDIUM : MIN_SHORT;
}
