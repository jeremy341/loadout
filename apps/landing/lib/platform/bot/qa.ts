// Pure rules for answered docs questions (the bot's BotQaCache). No database; every function has a bun test (qa.test.ts).
// The database wrappers are in qa-data.ts.
//
// API:
//   QA_FUZZY_MIN = 0.8, QA_STALE_DAYS = 30, QA_SCAN = 200 (rows read for a fuzzy match), QA_QUESTION_MAX = 500,
//   QA_ANSWER_MAX = 4000, QA_LINKS_MAX = 10, QA_LINK_MAX = 300
//   normaliseQuestion(raw) -> string        lower case, no punctuation, single spaces
//   tokens(text) -> string[]                the unique words of a normalised question
//   overlap(a, b) -> number                 Jaccard over the word sets, 0 to 1 (two empty sets score 0)
//   qaQuestionKey(raw) -> string            the scrubbed, normalised key a question is looked up and stored under
//   sameFacts(a, b) -> boolean              both questions use the same numbers and the same programme nouns
//   fuzzyMin(question) -> number            0.8 for a short question, higher for a long one (a changed word hides in a long one)
//   pickFuzzy(question, rows, min?) -> row | null    the best row with the same facts at or above min (first one wins a tie)
//   isStale(confirmedAt, now) -> boolean    confirmed more than 30 days ago
//   checkLinks(raw) -> Check<string[]>      doc links: site paths starting with a single "/"
import type { Check } from "./auth";
import { scrubQuestion } from "./scrub";

export const QA_FUZZY_MIN = 0.8;
export const QA_STALE_DAYS = 30;
export const QA_RETENTION_DAYS = 90;
export const QA_SCAN = 200;
export const QA_QUESTION_MAX = 500;
export const QA_ANSWER_MAX = 4000;
export const QA_LINKS_MAX = 10;
export const QA_LINK_MAX = 300;
const DAY_MS = 86_400_000;

// Names for the strings below. A question may be raw or already normalised; a word is one entry of a normalised question.
type QuestionText = string;
type Word = string;

// The words of a question: its runs of letters and digits, in lower case, one space apart.
export function normaliseQuestion(raw: QuestionText): QuestionText {
  const words = raw.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu);
  return words ? words.join(" ") : "";
}

// The text the cache works with is scrubbed first, so a name, age, handle or link never becomes a stored question or a lookup key.
// The bot also reduces the question to the words of the Docs before it sends it (an allow-list that needs the Docs vocabulary); this
// side runs the explicit scrub patterns again and caps the length, so an older or different bot cannot store more than that.
export function qaQuestionKey(raw: QuestionText): QuestionText {
  return normaliseQuestion(scrubQuestion(raw.slice(0, QA_QUESTION_MAX * 2)));
}

export function tokens(text: QuestionText): Word[] {
  const words = normaliseQuestion(text).split(" ").filter(Boolean);
  return [...new Set(words)];
}

export function overlap(a: QuestionText, b: QuestionText): number {
  const left = new Set(tokens(a));
  const right = new Set(tokens(b));
  if (left.size === 0 && right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared++;
  return shared / (left.size + right.size - shared);
}

// Kept identical to apps/bot/src/modules/docs/cacheMatch.ts: the same programme nouns and number words.
const ENTITIES = new Set([
  "tool", "system", "compute", "hardware", "research", "originality", "technical", "depth", "execution", "documentation", "ore", "xp", "era",
  "level", "lv", "requisition", "general", "field", "hour", "percent", "discount", "prize", "track", "ship", "stock",
]);
const NUMBER_WORDS = new Set([
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen",
  "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety", "hundred", "thousand",
]);
const SHORT_QUESTION_WORDS = 6;
const LONG_QUESTION_WORDS = 12;

function stem(word: Word): Word {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  return word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((item) => b.has(item));
}

export function sameFacts(a: QuestionText, b: QuestionText): boolean {
  const left = tokens(a);
  const right = tokens(b);
  const numbers = (list: readonly string[]) => new Set(list.filter((word) => /\d/.test(word) || NUMBER_WORDS.has(word)));
  const entities = (list: readonly string[]) => new Set(list.map(stem).filter((word) => ENTITIES.has(word)));
  return sameSet(numbers(left), numbers(right)) && sameSet(entities(left), entities(right));
}

export function fuzzyMin(question: QuestionText): number {
  const count = tokens(question).length;
  if (count > LONG_QUESTION_WORDS) return 0.92;
  return count > SHORT_QUESTION_WORDS ? 0.88 : QA_FUZZY_MIN;
}

export function pickFuzzy<T extends { question: string }>(question: QuestionText, rows: readonly T[], min = fuzzyMin(question)): T | null {
  let best: T | null = null;
  let bestScore = -1;
  for (const row of rows) {
    const score = overlap(question, row.question);
    if (score >= min && score > bestScore && sameFacts(question, row.question)) {
      best = row;
      bestScore = score;
    }
  }
  return best;
}

export function isStale(confirmedAt: Date, now: Date): boolean {
  return now.getTime() - confirmedAt.getTime() > QA_STALE_DAYS * DAY_MS;
}

export function qaRetentionCutoff(now: Date): Date {
  return new Date(now.getTime() - QA_RETENTION_DAYS * DAY_MS);
}

function isSitePath(link: unknown): link is string {
  if (typeof link !== "string" || link.length > QA_LINK_MAX) return false;
  return link.startsWith("/") && !link.startsWith("//");
}

export function checkLinks(raw: unknown): Check<string[]> {
  if (!Array.isArray(raw)) return { ok: false, message: "links must be a list" };
  if (raw.length > QA_LINKS_MAX) return { ok: false, message: `links must have at most ${QA_LINKS_MAX} entries` };
  const links: string[] = [];
  for (const link of raw) {
    if (!isSitePath(link)) {
      return { ok: false, message: "each link must be a site path starting with /" };
    }
    links.push(link);
  }
  return { ok: true, value: links };
}
