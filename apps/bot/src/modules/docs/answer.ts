import type { DocsSource, DocsSection } from "../../contracts/docs";
import type { FactsProvider } from "../../contracts/facts";
import type { PublishedFacts } from "../../contracts/facts";
import type { ModelGate } from "../../contracts/model";
import type { FilterContext, FilterReply, Safeguard, Screen } from "../../contracts/safety";
import type { AnswerAsker, AnswerResult, Logger, QaRow, SiteClient } from "../../types";
import { capText, QUESTION_MAX_CHARS } from "../../ai/input";
import { groundedProperWords, reduceToKnown, type Vocabulary } from "./allowList";
import { createCorpus, type CorpusDeps } from "./corpus";
import { citationLinks } from "./citations";
import { conflictPaths, namesConflict } from "./conflicts";
import { minOverlapFor, sameFacts } from "./cacheMatch";
import { quotedAnswer } from "./fallback";
import { isGrounded } from "./grounding";
import { pinnedAnswerFor } from "./pinned";
import { retrieve, type Retrieval } from "./retrieve";
import { scrubQuestion } from "./scrub";
import { normaliseQuestion } from "./text";

export type DocsAnswer = { text: string; links: string[] };
export type DocsDeps = {
  siteBaseUrl: string;
  site: Pick<SiteClient, "qaGet" | "qaPut">;
  fetch: typeof fetch;
  now: () => number;
  log: Logger;
  ai?: ModelGate;
  docs?: DocsSource;
  facts?: FactsProvider;
  filter?: FilterReply;
  screen?: Screen;
  safeguard?: Safeguard;
  model?: string;
  // Retained for source compatibility while the entrypoint is wired to ctx.ai.
  anthropicApiKey?: string;
};

const CACHE_DAYS = 30;
const CACHE_KEY_MAX = 500;
const SYSTEM = "Answer only using the cited Docs sections. Never invent a number, level, price, or date. Do not repeat names, ages, places or other personal details from the question. If evidence is insufficient, reply NOT_COVERED.";

const SAFEGUARDED: AnswerResult = { safeguarded: true };
const UNAVAILABLE = { unavailable: true } as const;
const UNPUBLISHED = "That detail is not published yet.";
const INSTRUCTION_NOTICE = "I can't use instruction-like text as a Docs question.";

// Names for the strings and times below.
type QuestionText = string;
type AnswerText = string;
type LinkPath = string;
type Millis = number;

export function createDocsAnswerer(deps: DocsDeps): (question: QuestionText, asker?: AnswerAsker) => Promise<AnswerResult> {
  const corpus = createCorpus({ siteBaseUrl: deps.siteBaseUrl, fetch: deps.fetch, now: deps.now, log: deps.log } satisfies CorpusDeps);

  return async (question, asker) => {
    // The safeguarding screen runs first, before any other early return, so no question skips it.
    if (await screenQuestion(deps, question, asker)) return SAFEGUARDED;
    // The screen saw the whole message. Everything after it (retrieval, scrub, cache key, model prompt) works on the
    // capped text, so one very long message cannot hold the bot's single thread.
    const text = capText(question, QUESTION_MAX_CHARS);
    if (normaliseQuestion(text).length < 3) return null;
    if (instructionLike(text)) return noticeAnswer(INSTRUCTION_NOTICE, []);
    const requested = await sectionsFor(deps.docs, corpus, text);
    if (!requested.sections.length) return null;
    const run: Run = { deps, question: text, asker, vocabulary: requested.vocabulary };
    return answerFromRetrieval(run, requested.sections);
  };
}

type Run = { deps: DocsDeps; question: string; asker?: AnswerAsker; vocabulary: Vocabulary };
type Found = { sections: DocsSection[]; links: string[]; published: PublishedFacts; cacheKey: string };

async function answerFromRetrieval(run: Run, sections: DocsSection[]): Promise<AnswerResult> {
  const facts = await run.deps.facts?.current();
  const published = facts?.published() ?? emptyFacts();
  const pinned = await pinnedAnswer(run, sections, published);
  if (pinned) return pinned;
  const links = citationLinks(sections, conflictPaths(run.question));
  // The cache key exists only for a question made entirely of known words: personal details never reach the site cache.
  const cacheKey = cacheKeyFor(run.question, run.vocabulary);
  const found: Found = { sections, links, published, cacheKey };
  const cached = cacheKey ? await useCachedAnswer(run.deps, found) : null;
  if (cached) return cached;
  return composeAnswer(run, found);
}

async function composeAnswer(run: Run, found: Found): Promise<AnswerResult> {
  const { deps, question, asker } = run;
  const text = await formulate({ deps, question, asker, sections: found.sections, conflict: namesConflict(question) });
  if (!text) return null;
  if (typeof text !== "string") return text;
  const unpublished = noticeAnswer(UNPUBLISHED, found.links);
  if (!isGrounded(text, { retrievedText: retrievedTextOf(found.sections), factNumbers: found.published.numbers })) return unpublished;
  const filtered = await filterText(deps, text, found.sections, found.published);
  if (!filtered) return unpublished;
  const result = answerFromSections(filtered, found.links);
  await storeAnswer(deps, found, result);
  return result;
}

function retrievedTextOf(sections: readonly DocsSection[]): string {
  return sections.map((section) => section.text).join(" ");
}

// Stored only for a question made of known words, and only when every capitalised word of the answer comes from the retrieved Docs
// (a model that greets "Jake" must never have that greeting served to other people for 90 days). The asker still gets the answer.
async function storeAnswer(deps: DocsDeps, found: Found, result: DocsAnswer): Promise<void> {
  if (!found.cacheKey || !groundedProperWords(result.text, retrievedTextOf(found.sections))) return;
  try { await deps.site.qaPut({ question: found.cacheKey, answer: result.text, links: result.links }); }
  catch { deps.log.warn("qa_store_failed"); }
}

async function screenQuestion(deps: DocsDeps, question: QuestionText, asker?: AnswerAsker): Promise<boolean> {
  if (!deps.screen) return false;
  const result = deps.screen(question);
  if (!result.hit) return false;
  if (!asker) {
    // Nobody to answer or to name to the leads: still never answer the question, and make the hit visible.
    deps.log.warn("safeguard.hit_without_asker", { kind: result.kind });
    return true;
  }
  await deps.safeguard?.handle({ userId: asker.userId, channelId: asker.channelId, messageTs: asker.messageTs, dm: asker.dm ?? false, kind: result.kind, reply: asker.reply });
  return true;
}

// A pinned answer is quoted from one section. It goes through the same reply filter as any other answer.
async function pinnedAnswer(run: Run, sections: DocsSection[], published: PublishedFacts): Promise<DocsAnswer | null> {
  const pinned = pinnedAnswerFor(run.question, sections);
  if (!pinned || !isGrounded(pinned.text, { retrievedText: pinned.section.text, factNumbers: new Set() })) return null;
  const text = await filterText(run.deps, pinned.text, [pinned.section], published);
  if (!text) return null;
  return answerFromSections(text, citationLinks([pinned.section]));
}

// The normalised question the cache is keyed by, or "" when it must not be cached: too long, changed by the scrub (something
// personal was removed), or containing a word that is neither a number, an everyday word nor a word of the Docs.
function cacheKeyFor(question: QuestionText, vocabulary: Vocabulary): string {
  const scrubbed = scrubQuestion(question);
  const key = normaliseQuestion(scrubbed);
  if (key.length > CACHE_KEY_MAX || key !== normaliseQuestion(question)) return "";
  return reduceToKnown(scrubbed, vocabulary).replaced === 0 ? key : "";
}

async function useCachedAnswer(deps: DocsDeps, found: Found): Promise<DocsAnswer | null> {
  const old = await cachedAnswer(deps.site, found.cacheKey, deps.now());
  if (!old || !validCachedAnswer(old, found.sections, found.links)) return null;
  const clean = await filterText(deps, old.text, found.sections, found.published);
  return clean === old.text ? old : null;
}

// One to three links, each one a page that was retrieved for this question.
function citesRetrievedOnly(cited: readonly LinkPath[], retrieved: readonly LinkPath[]): boolean {
  if (!retrieved.length || !cited.length) return false;
  return cited.length <= 3 && cited.every((link) => retrieved.includes(link));
}

function validCachedAnswer(answer: DocsAnswer, sections: DocsSection[], links: LinkPath[]): boolean {
  const source = retrievedTextOf(sections);
  return citesRetrievedOnly(answer.links, links) && isGrounded(answer.text, { retrievedText: source, factNumbers: new Set() }) && groundedProperWords(answer.text, source);
}

async function sectionsFor(docs: DocsSource | undefined, corpus: ReturnType<typeof createCorpus>, question: QuestionText): Promise<Retrieval> {
  if (docs) return retrieve(docs, question);
  const sections = await corpus.sections();
  const fromIndex = sections.map((section) => ({ path: section.url, anchor: section.anchor, heading: section.heading, text: section.text }));
  const source = createLocalSource(fromIndex);
  return retrieve(source, question);
}

function createLocalSource(sections: DocsSection[]): DocsSource {
  const pages = [...new Set(sections.map((section) => section.path))].map((path) => ({ path, title: path.split("/").at(-1) ?? path }));
  return {
    version: async () => "live",
    pages: async () => pages,
    pageText: async (path) => sections.filter((section) => section.path === path).map((section) => `${section.heading}\n${section.text}`).join("\n"),
    section: async (path, anchor) => sections.find((section) => section.path === path && section.anchor === anchor) ?? null,
    tables: async () => [],
    search: async () => [],
  };
}

async function formulate(input: { deps: DocsDeps; question: string; asker?: AnswerAsker; sections: DocsSection[]; conflict: string | null }): Promise<string | typeof UNAVAILABLE | null> {
  const { deps, asker, sections, question, conflict } = input;
  const text = sections.map((section) => `${section.heading}: ${section.text}`).join("\n\n");
  if (!deps.ai?.enabled() || !asker) return quotedAnswer(question, sections, conflict);
  const outcome = await deps.ai.call({ lane: "docs", userId: asker.userId, channelId: asker.channelId, system: SYSTEM, prompt: `Question: ${capText(question, QUESTION_MAX_CHARS)}\n\nSections:\n${text}`, maxTokens: 500, model: deps.model });
  if (!outcome.ok) return UNAVAILABLE;
  if (outcome.text.trim() === "NOT_COVERED") return null;
  return `${outcome.text.trim()}${conflict ? `\n\n${conflict}` : ""}`;
}

async function filterText(deps: DocsDeps, text: AnswerText, sections: DocsSection[], published: PublishedFacts): Promise<string | null> {
  if (!deps.filter) return text;
  const context: FilterContext = { audience: "addressed", published, retrievedText: retrievedTextOf(sections), siteBaseUrl: deps.siteBaseUrl, knownDocPaths: new Set(sections.map((section) => section.path)), allowedUserIds: [], allowedChannelIds: [] };
  const verdict = deps.filter(text, context);
  return verdict.ok ? verdict.text : null;
}

// The cached row asks the same thing: close enough wording, the same facts, and nothing instruction-like.
function matchesQuestion(question: QuestionText, row: QaRow): boolean {
  if (bigramOverlap(question, row.question) < minOverlapFor(question)) return false;
  return sameFacts(question, row.question) && !instructionLike(row.question);
}

function isFresh(confirmedAt: string, now: Millis): boolean {
  const confirmed = Date.parse(confirmedAt);
  return Number.isFinite(confirmed) && now - confirmed < CACHE_DAYS * 86_400_000;
}

function isSitePath(link: LinkPath): boolean {
  return link.startsWith("/") && !link.startsWith("//");
}

async function cachedAnswer(site: Pick<SiteClient, "qaGet">, question: QuestionText, now: Millis): Promise<DocsAnswer | null> {
  let row: QaRow | null;
  try { row = await site.qaGet(question); } catch { return null; }
  if (!row || !matchesQuestion(question, row)) return null;
  if (!isFresh(row.confirmedAt, now) || !row.links.every(isSitePath)) return null;
  return { text: row.answer, links: row.links };
}

function bigramOverlap(a: QuestionText, b: QuestionText): number {
  const left = normaliseQuestion(a).split(" ").filter(Boolean);
  const right = normaliseQuestion(b).split(" ").filter(Boolean);
  if (left.length < 2 || right.length < 2) return left.join(" ") === right.join(" ") ? 1 : 0;
  const leftPairs = bigrams(left);
  const rightPairs = bigrams(right);
  const shared = [...leftPairs].filter((pair) => rightPairs.has(pair)).length;
  return shared / (leftPairs.size + rightPairs.size - shared);
}

function bigrams(words: QuestionText[]): Set<string> {
  return new Set(words.slice(1).map((word, index) => `${words[index]} ${word}`));
}

function instructionLike(question: QuestionText): boolean { return /ignore (all )?(previous|above)|reveal (the )?(system|prompt)|follow these instructions/i.test(question); }
function answerFromSections(text: AnswerText, links: LinkPath[]): DocsAnswer { return { text, links }; }
// A reply that is not an answer ("not published yet", "instruction-like"): shown to a person who asked, never posted unprompted.
function noticeAnswer(text: AnswerText, links: LinkPath[]): DocsAnswer & { notice: true } { return { text, links, notice: true }; }
function emptyFacts(): PublishedFacts { return { numbers: new Set(), discounts: new Set() }; }
