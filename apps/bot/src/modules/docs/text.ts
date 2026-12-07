// Pure text helpers for the docs answerer, no I/O. Reading HTML is in html.ts and is re-exported here.
// API: normaliseQuestion(q) -> lower case, no punctuation; tokens(q) -> content words (stop words removed);
//      overlap(a, b) -> Jaccard similarity of two questions' content words (0 to 1);
//      scorePassages(question, passages) -> ranked matches; answerFromCorpus(question, passages) -> top passages or null;
//      parseSitemapLocs(xml), isDocUrl(url, origin), chunkText(text).
export type Passage = { url: string; title: string; text: string };
import { decodeEntities } from "./html";

export { decodeEntities, extractHtmlSections, htmlToText, type HtmlSection } from "./html";

// Names for the strings below. To the compiler each one is a plain string. A question may be raw or already normalised.
type QuestionText = string;
type Word = string;
type SitemapXml = string;
type PageAddress = string;
type SitePath = string;
type SiteOrigin = string;
type PageText = string;

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "but", "by", "can", "could", "do", "does", "for", "from", "how", "i",
  "if", "in", "is", "it", "its", "me", "my", "no", "not", "of", "on", "or", "so", "that", "the", "their", "they", "this",
  "to", "was", "we", "what", "when", "where", "which", "who", "why", "will", "with", "would", "you", "your", "there",
  "should",
]);

// The words of a question: its runs of letters and digits, in lower case, one space apart.
export function normaliseQuestion(question: QuestionText): QuestionText {
  const words = question.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  return words ? words.join(" ") : "";
}

export function tokens(question: QuestionText): Word[] {
  return normaliseQuestion(question)
    .split(" ")
    .filter((w) => w.length > 0 && !STOP_WORDS.has(w));
}

export function overlap(a: QuestionText, b: QuestionText): number {
  const setA = new Set(tokens(a));
  const setB = new Set(tokens(b));
  if (setA.size === 0 && setB.size === 0) return 0;
  let shared = 0;
  for (const t of setA) if (setB.has(t)) shared++;
  const union = setA.size + setB.size - shared;
  return union === 0 ? 0 : shared / union;
}

export type Scored = { passage: Passage; matched: number; score: number };

// Keyword score: the share of the question's distinct content words found in the passage (title included).
export function scorePassages(question: QuestionText, passages: readonly Passage[]): Scored[] {
  const wanted = [...new Set(tokens(question))];
  if (wanted.length === 0) return [];
  return passages.map((passage) => {
    const found = new Set(tokens(`${passage.title} ${passage.text}`));
    const matched = wanted.filter((w) => found.has(w)).length;
    return { passage, matched, score: matched / wanted.length };
  });
}

// A passage counts only when enough distinct words match: two of them, or all of them for a one or two word question.
const MIN_SCORE = 0.3;

export function answerFromCorpus(question: QuestionText, passages: readonly Passage[], limit = 3): Scored[] | null {
  const distinct = new Set(tokens(question)).size;
  if (distinct === 0) return null;
  const minMatched = Math.min(2, distinct);
  const ranked = scorePassages(question, passages)
    .filter((s) => s.matched >= minMatched && s.score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return ranked.length > 0 ? ranked : null;
}

export function parseSitemapLocs(xml: SitemapXml): PageAddress[] {
  const locs: PageAddress[] = [];
  for (const m of xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)) {
    if (m[1]) locs.push(decodeEntities(m[1]));
  }
  return locs;
}

function isDocsPath(path: SitePath): boolean {
  return path === "/docs" || path.startsWith("/docs/");
}

// Under /docs, not an internal plans path, not a sitemap.
function isCrawlablePath(path: SitePath): boolean {
  if (!isDocsPath(path)) return false;
  return !path.split("/").includes("plans") && !path.endsWith(".xml");
}

// A page the corpus may fetch: same origin as the site and a crawlable path.
export function isDocUrl(url: PageAddress, origin: SiteOrigin): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.origin !== origin || u.hash) return false;
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  return isCrawlablePath(u.pathname);
}

// Splits text into passages of about maxChars, breaking on blank lines first, then hard-splitting long paragraphs.
export function chunkText(text: PageText, maxChars = 900): PageText[] {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap((p) => {
      if (p.length <= maxChars) return [p];
      const parts: string[] = [];
      for (let i = 0; i < p.length; i += maxChars) parts.push(p.slice(i, i + maxChars));
      return parts;
    });
  const chunks: string[] = [];
  let current = "";
  for (const p of paragraphs) {
    if (current && current.length + p.length + 2 > maxChars) {
      chunks.push(current);
      current = p;
    } else {
      current = current ? `${current}\n\n${p}` : p;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
