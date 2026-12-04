import { PROGRAM, RETRIEVAL_CANDIDATES } from "../config.js";
import { MAX_TOKENS, UNTRUSTED_HEADER } from "../ai/persona.js";
import { aiCall, AIError, aiEnabled, AI_DISABLED, NO_CREDITS, RATE_LIMITED } from "../ai/client.js";
import { expandQuery } from "../ai/synonyms.js";
import { matchPinned } from "../ai/pinned.js";
import { matchSupplement, renderSupplement } from "../ai/supplement.js";
import { sanitizeAIOutput } from "../ai/outputFilter.js";
import { anchorOf, bm25, coverage, pageOf, type DocSection, type ParsedIndex } from "./bm25.js";
import { getIndex, getIndexMeta, getSectionBody } from "./store.js";
import { conflictCandidateUrls, matchConflicts, RULE_AUTHORITY_URL, type ConflictEntry } from "./conflicts.js";
import { absolutize, citeLabel, clip, NO_ANSWER, normalizeQuestion, slackLink } from "./text.js";
import { lookupCache, storeCache, type AnswerKind } from "./cache.js";
import { db } from "../db/client.js";
import { audit } from "../audit.js";
import { runtime } from "../runtime.js";

// The docs answer pipeline, SPEC §5.5.
//
//   question → normalise → pinned? → cache? → synonym expansion → BM25 top 12
//     → score floor → allowlist → section text (budgeted) → answer model
//     → NO_ANSWER? → output filter → cache → reply with citations
//
// Two design points that are easy to get wrong and are load-bearing here:
//
// 1. The corpus text goes to **this** call and nowhere else. Ordinary chat
//    messages must not pay the docs token cost (§5.6), so nothing in src/chat/
//    ever pastes a section into the persona prompt.
// 2. The retrieval set is capped by both a count and a character budget. Section
//    sizes are median 426 / p90 942 / max 2,362 characters, so six sections is
//    normally ~3k characters and the 12k cap only bites on pathological pages.

export interface AnswerRequest {
  question: string;
  askerId?: string | null;
  /** Skip the cache read as well as the write, for /hannes-ask --fresh. */
  fresh?: boolean;
}

export interface AnswerResult {
  kind: AnswerKind;
  text: string;
  /** Doc-relative section URLs, in the order the reply leans on them. */
  citations: string[];
  cached: boolean;
  /** Sections whose text actually reached the model. */
  used: DocSection[];
  /** Human-readable notes appended under the answer (truncation, conflict). */
  notes: string[];
  /** Why a non-answer happened, for /hannes-sources and the gap log. */
  reason?: "index_missing" | "too_short" | "no_candidates" | "no_answer" | "filtered" | "ai_disabled";
}

/** §5.6 grounding rules. Verbatim intent of rules 1–8, as an explicit list. */
export const GROUNDING_RULES: readonly string[] = [
  "Answer only from the SECTIONS block below. Do not use outside knowledge for any program fact.",
  "Every number you state must appear verbatim in one of the sections. If it is not there, it does not exist as far as you are concerned.",
  "Cite the section URL for every claim, inline, in Slack form: <https://loadout.dino.icu/docs/progress#work|progress#work>. Only use URLs that appear in the SECTIONS block.",
  `If the sections do not contain the answer, reply with exactly ${NO_ANSWER} and nothing else.`,
  "If two sections disagree, name both pages, say which one is more specific, and follow the more specific one. Never silently pick.",
  "If a section says a value is unconfirmed, unsettled, draft or still being set, say so in the answer.",
  "Never produce a date, a money price, a level threshold or an approval that is not in the sections.",
  "Never state a figure the sections do not publish, even if it seems consistent with them.",
  "Be direct: answer first, citation second, working third. Two or three sentences unless the question needs steps.",
];

function answerSystemPrompt(): string {
  return [
    `You are the LOADOUT docs answerer. You are not ${PROGRAM.name} and you do not speak for the team.`,
    "RULES",
    GROUNDING_RULES.map((r) => `- ${r}`).join("\n"),
    `The program site is ${PROGRAM.site}. Section URLs below are relative to it.`,
  ].join("\n");
}

/** Everything the model is allowed to emit as a link. */
function allowedLinkUrls(sections: Section[]): Set<string> {
  const out = new Set<string>();
  for (const s of sections) {
    out.add(s.url);
    out.add(absolutize(s.url));
  }
  return out;
}

interface Section {
  url: string;
  title: string;
  heading: string;
  body: string;
  origin: string;
}

/**
 * Rewrite anything that could be a fabricated citation into either a verified
 * link or plain text, and collect what was used.
 *
 * A hallucinated `<https://loadout.dino.icu/docs/magic|x>` would pass the host
 * allowlist, so the check is membership of the set actually retrieved, not
 * "looks like a docs URL". Dropping the link and keeping the words is deliberate:
 * the sentence may still be grounded in another section, and deleting the whole
 * reply because one parenthetical was invented loses a correct answer.
 */
function reconcileLinks(text: string, allowed: Set<string>): { text: string; used: string[] } {
  const used: string[] = [];
  const note = (url: string) => {
    const rel = url.replace(/^https?:\/\/[^/]+/i, "");
    const key = allowed.has(rel) ? rel : allowed.has(url) ? url : null;
    if (key && !used.includes(key)) used.push(key);
    return key;
  };

  let out = text.replace(/<(https?:\/\/[^|>\s]+)(?:\|([^>]*))?>/gi, (_m, url: string, label?: string) => {
    return note(url) ? `<${url}|${label || citeLabel(url)}>` : label || "";
  });
  out = out.replace(/https?:\/\/[^\s<>|)\]]+/gi, (url) => (note(url) ? url : url.replace(/\./g, "[.]")));

  // Relative forms the model invented ("<docs/progress#work|…>") are not valid
  // Slack links anyway; resolve the ones that match a retrieved section.
  out = out.replace(/<(\/?docs\/[^|>\s]+)(?:\|([^>]*))?>/gi, (m, path: string, label?: string) => {
    const rel = path.startsWith("/docs") ? path : `/docs/${path.replace(/^\/?docs\/?/, "")}`;
    return note(rel) ? slackLink(rel, label || citeLabel(rel)) : label || m;
  });

  for (const s of allowed) if (!used.includes(s) && s.startsWith("/docs") && out.includes(s)) used.push(s);
  return { text: out, used };
}

/** §5.6: more than four distinct citations get collapsed. */
function collapseCitations(citations: string[], max = 4): { inline: string[]; more: string[] } {
  if (citations.length <= max) return { inline: citations, more: [] };
  return { inline: citations.slice(0, max), more: citations.slice(max) };
}

async function recordGap(question: string, closest: string[]): Promise<void> {
  const norm = normalizeQuestion(question);
  if (!norm) return;
  const now = new Date().toISOString();
  try {
    // Read-modify-write rather than `on conflict do update set occurrences =
    // occurrences + 1`, because the query builder speaks the PostgREST-shaped
    // vocabulary of the port and cannot emit a raw expression. The unique index
    // on question_norm is the backstop: two concurrent writers, one insert wins,
    // the loser retries as an update, so the worst case is an off-by-one in a
    // count nobody acts on.
    const found = await db().from("hannes_doc_gaps").select("id, occurrences").eq("question_norm", norm).maybeSingle();
    if (found.data) {
      await db()
        .from("hannes_doc_gaps")
        .update({ occurrences: Number(found.data.occurrences ?? 0) + 1, last_seen_at: now })
        .eq("id", (found.data as { id: number }).id);
      return;
    }
    const inserted = await db()
      .from("hannes_doc_gaps")
      .insert({ question_norm: norm, occurrences: 1, closest_urls: closest.slice(0, 4), first_seen_at: now, last_seen_at: now });
    if (inserted.error) {
      await db().from("hannes_doc_gaps").update({ last_seen_at: now }).eq("question_norm", norm);
    }
  } catch (e) {
    console.warn("[answer] gap record failed:", (e as Error).message);
  }
}

/** Rank pinned / conflict sections first, then BM25 hits, de-duplicated by URL. */
function assembleCandidates(index: ParsedIndex, question: string, forced: string[], limit: number): { candidates: DocSection[]; floorDropped: number } {
  const { terms } = expandQuery(question);
  const hits = bm25(index, question, { expand: terms, limit: RETRIEVAL_CANDIDATES });
  const minScore = runtime.docs.minScore;

  const eligible = hits.filter((h) => h.score >= minScore);
  const floorDropped = hits.length - eligible.length;

  const ordered: DocSection[] = [];
  const seen = new Set<string>();

  for (const url of forced) {
    if (seen.has(url)) continue;
    const id = index.byUrl.get(url);
    const stored = id === undefined ? undefined : index.stored.get(id);
    // A pinned URL that has left the corpus is skipped rather than guessed at:
    // citing a page Hannes can no longer read is the failure this whole layer
    // exists to prevent.
    if (id === undefined || !stored) continue;
    ordered.push({
      id,
      url: stored.url,
      title: stored.title,
      heading: stored.heading,
      snippet: stored.snippet,
      page: pageOf(stored.url),
      anchor: anchorOf(stored.url),
      score: Number.POSITIVE_INFINITY,
    });
    seen.add(url);
  }
  for (const h of eligible) {
    if (seen.has(h.url)) continue;
    seen.add(h.url);
    ordered.push(h);
  }
  return { candidates: ordered.slice(0, limit), floorDropped };
}

/**
 * Build the Section list under a total character budget (§5.6): keep rank order,
 * truncate the lowest-ranked, and say so rather than silently shortening.
 */
async function budgetedSections(
  index: ParsedIndex,
  candidates: DocSection[],
  maxChars: number,
  conflicts: ConflictEntry[],
): Promise<{ sections: Section[]; truncated: string[] }> {
  const sections: Section[] = [];
  const truncated: string[] = [];
  let used = 0;

  for (const c of candidates) {
    // C14: an empty snippet means "needs a page fetch", never "no content".
    const lookup = await getSectionBody(c.url);
    const body = lookup.body.trim();
    if (!body) continue;
    const remaining = maxChars - used;
    if (remaining <= 120) {
      truncated.push(c.url);
      continue;
    }
    const fit = body.length > remaining ? `${clip(body, remaining - 1)}\n[section truncated]` : body;
    if (body.length > remaining) truncated.push(c.url);
    used += fit.length;
    sections.push({ url: c.url, title: c.title, heading: c.heading, body: fit, origin: lookup.origin });
  }

  // A conflict is only a conflict if both sides are actually in front of the model.
  for (const conflict of conflicts) {
    const wanted = conflictCandidateUrls(conflict);
    const present = new Set(sections.map((s) => s.url));
    for (const url of wanted) {
      if (present.has(url)) continue;
      const lookup = await getSectionBody(url);
      if (!lookup.body.trim()) continue;
      if (used + lookup.body.length > maxChars) break;
      used += lookup.body.length;
      const id = index.byUrl.get(url) ?? -1;
      const stored = index.stored.get(id);
      sections.push({
        url,
        title: stored?.title ?? "",
        heading: stored?.heading ?? "",
        body: lookup.body.trim(),
        origin: lookup.origin,
      });
    }
  }
  return { sections, truncated };
}

function renderSections(sections: Section[]): string {
  return sections
    .map((s, i) => {
      const head = [s.title, s.heading].filter(Boolean).join(" › ");
      return `[${i + 1}] ${s.url}\n${head ? `${head}\n` : ""}${s.body}`;
    })
    .join("\n\n---\n\n");
}

function conflictDirectives(conflicts: ConflictEntry[]): string[] {
  return conflicts.map(
    (c) =>
      `CONFLICT ${c.id} (${c.topic}): ${c.sides
        .map((s) => (s.role === "external" ? `${s.source} says something different (${s.url || "not in the docs"})` : `${s.url} (${s.role})`))
        .join(" vs. ")}. Follow the specific/dedicated page: ${c.why} Name both pages in your reply and link ${RULE_AUTHORITY_URL}.`,
  );
}

/**
 * The public entry point. Never throws: every failure mode returns a result the
 * caller can post, because this runs inside a Slack event handler where an
 * exception means the user silently gets nothing.
 */
export async function answerQuestion({ question, askerId = null, fresh = false }: AnswerRequest): Promise<AnswerResult> {
  const norm = normalizeQuestion(question);
  if (norm.length < 8) {
    return { kind: "no_answer", text: "", citations: [], cached: false, used: [], notes: [], reason: "too_short" };
  }

  const index = getIndex();
  if (!index) {
    return {
      kind: "no_answer",
      text: "",
      citations: [],
      cached: false,
      used: [],
      notes: [],
      reason: "index_missing",
    };
  }
  const meta = getIndexMeta();

  if (!fresh) {
    const hit = await lookupCache(norm, meta.hash);
    if (hit) {
      return { kind: "docs", text: hit.answer, citations: hit.citations, cached: true, used: [], notes: [] };
    }
  }

  // §5.7: two decided mechanics have no docs page. Route before retrieval, which
  // returns zero hits for them by construction.
  const supplement = matchSupplement(norm);
  if (supplement) {
    const text = renderSupplement(supplement);
    return { kind: "supplement", text, citations: [], cached: false, used: [], notes: [] };
  }

  const pinned = matchPinned(norm);
  const conflicts = matchConflicts(norm);
  const forced = [...(pinned?.citations ?? []), ...conflicts.flatMap(conflictCandidateUrls)];

  const { candidates, floorDropped } = assembleCandidates(index, norm, forced, runtime.docs.topK);
  if (!candidates.length) {
    await recordGap(question, []);
    void audit({ action: "docs_no_candidates", slackId: askerId, target: norm.slice(0, 120), result: "ok", meta: { coverage: coverage(index, norm) } }, false);
    return { kind: "no_answer", text: "", citations: [], cached: false, used: [], notes: [], reason: "no_candidates" };
  }

  if (!aiEnabled()) {
    // Snippet-only mode is a legitimate configuration (§0.6). Hand back the
    // links, which is the useful half of the answer.
    const citations = candidates.map((c) => c.url);
    return {
      kind: "no_answer",
      text: "",
      citations,
      cached: false,
      used: candidates,
      notes: [`Answer model not configured (${AI_DISABLED}). Links only.`],
      reason: "ai_disabled",
    };
  }

  const { sections, truncated } = await budgetedSections(index, candidates, runtime.docs.maxChars, conflicts);
  if (!sections.length) {
    await recordGap(question, candidates.map((c) => c.url));
    return {
      kind: "no_answer",
      text: "",
      citations: candidates.map((c) => c.url),
      cached: false,
      used: candidates,
      notes: [],
      reason: "no_answer",
    };
  }

  const directives = [
    pinned?.mustCover?.length ? `Address these aspects, in this order: ${pinned.mustCover.join("; ")}.` : "",
    ...conflictDirectives(conflicts),
  ].filter(Boolean);

  const userTurn = [
    `QUESTION:\n${question.trim()}`,
    directives.length ? `INSTRUCTIONS FOR THIS QUESTION:\n${directives.map((d) => `- ${d}`).join("\n")}` : "",
    `${UNTRUSTED_HEADER}\n\nSECTIONS:\n\n${renderSections(sections)}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  let raw = "";
  try {
    const res = await aiCall({
      tier: "answer",
      messages: [
        { role: "system", content: answerSystemPrompt() },
        { role: "user", content: userTurn },
      ],
      max_tokens: MAX_TOKENS.answer,
      temperature: 0.2,
    });
    raw = res.data.choices?.[0]?.message?.content ?? "";
  } catch (e) {
    const code = e instanceof AIError ? e.code : RATE_LIMITED;
    console.warn("[answer] model call failed:", code);
    return {
      kind: "no_answer",
      text: "",
      citations: sections.map((s) => s.url),
      cached: false,
      used: candidates,
      notes: [code === NO_CREDITS ? "Out of model credits." : code === AI_DISABLED ? "Answer model not configured." : "Model unavailable."],
      reason: "ai_disabled",
    };
  }

  const trimmed = raw.trim();
  if (!trimmed || trimmed.toUpperCase().includes(NO_ANSWER)) {
    await recordGap(question, sections.map((s) => s.url));
    return { kind: "no_answer", text: "", citations: sections.map((s) => s.url), cached: false, used: candidates, notes: [], reason: "no_answer" };
  }

  const allowed = allowedLinkUrls(sections);
  const reconciled = reconcileLinks(trimmed, allowed);
  const inlineUsed = reconciled.used.length ? reconciled.used : sections.slice(0, 3).map((s) => s.url);
  const { inline, more } = collapseCitations(inlineUsed);

  const notes: string[] = [];
  if (more.length) notes.push(`more: ${more.map((u) => absolutize(u)).join(" · ")}`);
  if (truncated.length) notes.push(`trimmed for length: ${truncated.map(citeLabel).join(", ")}`);
  if (conflicts.length) notes.push(`Pages disagree on this; ${RULE_AUTHORITY_URL} lists what is citable.`);
  if (floorDropped) notes.push(`${floorDropped} weaker match${floorDropped === 1 ? "" : "es"} left out.`);

  const withSources = appendSources(reconciled.text, inline);
  const safe = sanitizeAIOutput(withSources);
  if (!safe) {
    // §5.8: never cache anything the filter flagged.
    void audit({ action: "docs_answer_filtered", slackId: askerId, target: norm.slice(0, 120), result: "denied", meta: { sections: inline.length } }, false);
    return { kind: "filtered", text: "", citations: inline, cached: false, used: candidates, notes: [], reason: "filtered" };
  }

  const kind: AnswerKind = conflicts.length ? "conflict" : "docs";
  await storeCache(question, { answer: safe, citations: inline, indexHash: meta.hash, kind });
  return { kind, text: safe, citations: inline, cached: false, used: candidates, notes };
}

/** A short source line under the answer, unless every citation is already inline. */
function appendSources(text: string, citations: string[]): string {
  if (!citations.length) return text;
  const mentioned = citations.filter((c) => text.includes(c) || text.includes(citeLabel(c)));
  if (mentioned.length === citations.length) return text;
  const line = citations.map((c) => slackLink(c)).join(" · ");
  return `${text}\n\nSources: ${line}`;
}
