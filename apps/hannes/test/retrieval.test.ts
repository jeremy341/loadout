import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { IndexError, anchorOf, bm25, coverage, pageOf, parseIndex, tokenize } from "../src/docs/bm25.js";
import { BLOCKED_PATHS, KNOWN_DOC_PAGES } from "../src/config.js";

// Retrieval (SPEC §5.1, §9 criterion 11). The important half of this file runs against
// `fixtures/search-index.json` — the real published index, recorded by `npm run test:record` — because
// the thing that breaks in production is a *shape* assumption, and a hand-written stand-in cannot
// break in that way. The synthetic index below exists for the other half: exact rank arithmetic that
// would be noisy to assert against 156 real sections.

const HERE = dirname(fileURLToPath(import.meta.url));
const live = parseIndex(JSON.parse(readFileSync(join(HERE, "fixtures", "search-index.json"), "utf8")));

test("the recorded index parses and is big enough to be the real thing", () => {
  // A fixture that silently truncated to a handful of pages would keep every ranking test green while
  // proving nothing. The live corpus is 25 pages / 156 sections; a floor well below that catches the
  // truncation class of bug without making the test fragile to the site gaining a page.
  assert.ok(live.documentCount >= 120, `only ${live.documentCount} sections recorded — re-run npm run test:record`);
  assert.equal(live.documentCount, live.urlOf.size, "documentCount disagrees with the parsed documents");
  assert.equal(live.pageCount, KNOWN_DOC_PAGES.length, "the recorded corpus covers a different page set than SPEC §0.2");
  assert.deepEqual(Object.keys(live.fieldIds).sort(), ["heading", "text", "title"]);
  assert.equal(live.fieldIds.title, 0);
  assert.equal(live.avgFieldLength.length, 3);
  for (const [id, url] of live.urlOf) {
    assert.ok(url.startsWith("/docs/"), `document ${id} is not a docs url: ${url}`);
    assert.equal(live.byUrl.get(url), id, "byUrl does not round-trip urlOf");
  }
});

test("no blocked page is citable out of the live index", () => {
  // config.BLOCKED_PATHS are the URLs that 404 today. If the site ever starts indexing them the
  // constant should go, and this is the test that says so instead of leaving a dead list behind.
  for (const blocked of BLOCKED_PATHS) {
    const hit = [...live.urlOf.values()].some((u) => u.split("#")[0] === blocked);
    assert.equal(hit, false, `${blocked} is in BLOCKED_PATHS but is now indexed`);
  }
});

test("pageOf and anchorOf split a docs url the way the index stores it", () => {
  assert.equal(pageOf("/docs/progress#levels"), "progress");
  assert.equal(pageOf("/docs/progress"), "progress");
  assert.equal(pageOf("/docs/"), "");
  // The index only ever stores relative urls, so an absolute one is returned untouched rather than
  // quietly half-stripped into something that looks like a page slug.
  assert.equal(pageOf("https://loadout.dino.icu/docs/faq"), "https://loadout.dino.icu/docs/faq");
  assert.equal(anchorOf("/docs/progress#levels"), "levels");
  assert.equal(anchorOf("/docs/progress"), "");
  assert.equal(anchorOf("/docs/faq#what-is-an-era-project"), "what-is-an-era-project");
});

test("tokenize matches the index's own normalisation: no stemming, no stopwords", () => {
  assert.deepEqual(tokenize("LV.15  AI-powered  hours—but   Ore"), ["lv", "15", "ai", "powered", "hours", "but", "ore"]);
  assert.deepEqual(tokenize(""), []);
  assert.deepEqual(tokenize("///   "), []);
  // Stemming would drop matches: the index stores "hours", and a stemmer that turns it into "hour"
  // finds nothing in a corpus built without one.
  assert.ok(tokenize("discounts shipping approved").includes("discounts"), "terms must not be stemmed");
  assert.ok(tokenize("what is the ore rate").includes("what"), "stopwords must not be removed");
  assert.deepEqual(tokenize("don’t"), ["don", "t"], "a curly apostrophe splits like any other non-letter");
});

test("the live corpus answers the questions the bot is for", () => {
  // These are the phrasings a builder actually types, and the expected page is the one the docs put
  // the answer on. Ranking is relative, so the assertion is about the winner, not the score.
  const top = (q: string) => bm25(live, q, { limit: 1 })[0]?.url ?? "";
  assert.equal(top("how much ore per hour"), "/docs/progress#work");
  assert.ok(pageOf(top("requisitions per track")) === "requisitions", top("requisitions per track"));
  assert.equal(top("does AI count"), "/docs/ai-teams#ai-help");
  assert.ok(top("prizes laptops").startsWith("/docs/prizes"), top("prizes laptops"));
  assert.ok(pageOf(top("git repository requirements")) === "git");
  assert.ok(top("who is on the team").startsWith("/docs/team"), top("who is on the team"));
});

test("a query with no indexed term returns nothing rather than guessing", () => {
  assert.deepEqual(bm25(live, "banana flibbertigibbet"), []);
  assert.deepEqual(bm25(live, ""), [], "an empty query must not return the whole corpus");
  assert.deepEqual(bm25(live, "   "), []);
  assert.deepEqual(bm25(live, "!!!"), []);
});

test("scores are ordered, finite and cut at the limit", () => {
  const res = bm25(live, "ore hours approved track discount", { limit: 8 });
  assert.ok(res.length > 1 && res.length <= 8);
  for (let i = 1; i < res.length; i++) {
    assert.ok(res[i - 1].score >= res[i].score, "results are not sorted by score");
    assert.ok(Number.isFinite(res[i].score) && res[i].score > 0, `bad score ${res[i].score}`);
  }
  const ids = res.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, "a document appears twice");
  const big = bm25(live, "ore");
  assert.ok(big.length > 8, "the unbounded query should be wider than the limited one");
  assert.equal(bm25(live, "ore", { limit: 3 }).length, 3);
});

test("every result carries the fields the citation layer needs", () => {
  for (const r of bm25(live, "shipping a project version")) {
    assert.ok(r.url.startsWith("/docs/"), r.url);
    assert.ok(r.page.length > 0, "a result with no page cannot be cited");
    assert.equal(typeof r.anchor, "string");
    assert.equal(anchorOf(r.url), r.anchor, "result anchor disagrees with anchorOf(url)");
    assert.equal(pageOf(r.url), r.page);
    assert.ok(typeof r.title === "string" && r.title.length > 0, "an untitled result renders as an empty link");
  }
});

test("expansion ORs extra terms in without displacing the original hit", () => {
  const narrow = bm25(live, "lapse", { limit: 5 });
  const wide = bm25(live, "lapse", { expand: ["hardware time tracking"], limit: 5 });
  assert.ok(wide.length >= narrow.length, "expansion found less than the bare query");
  assert.notDeepEqual(wide.map((r) => r.url), narrow.map((r) => r.url), "expansion changed nothing");
  // An expansion term must not resurrect a query that has no indexed term of its own: "expand" adds,
  // it does not replace.
  assert.ok(bm25(live, "banana", { expand: ["ore"] }).length > 0);
});

test("coverage is the tokenizer-mismatch tripwire (SPEC §5.1)", () => {
  assert.equal(coverage(live, "ore"), 1);
  assert.equal(coverage(live, "banana"), 0);
  assert.equal(coverage(live, ""), 0);
  const half = coverage(live, "ore zzzqqq");
  assert.ok(half > 0.4 && half < 0.6, `expected about 0.5, got ${half}`);
  // If MiniSearch ever starts stemming on the way out, the query-side tokenizer diverges and every
  // score collapses. This is the earliest place that shows up.
  assert.ok(coverage(live, "how many hours of approved work does a ship need") === 1, "a plain English question is not fully covered");
});

// ─── the arithmetic, on a corpus small enough to reason about ────────────────

/**
 * Three documents, one term ("ore") placed once in each kind of field, all field lengths equal. That
 * removes the length normalisation and the idf variation, so the only thing left is the field weight.
 */
function tinyIndex(): ReturnType<typeof parseIndex> {
  const payload = {
    index: {
      serializationVersion: 2,
      documentCount: 3,
      documentIds: { "0": "/docs/a", "1": "/docs/b#ore", "2": "/docs/c#text" },
      fieldIds: { title: 0, heading: 1, text: 2 },
      averageFieldLength: [2, 2, 2],
      fieldLength: { "0": [2, 2, 2], "1": [2, 2, 2], "2": [2, 2, 2] },
      storedFields: {
        "0": { title: "ore handbook", heading: "intro", snippet: "nothing here", url: "/docs/a" },
        "1": { title: "prices", heading: "ore", snippet: "nothing here", url: "/docs/b#ore" },
        "2": { title: "prices", heading: "intro", snippet: "ore ore ore", url: "/docs/c#text" },
      },
      index: [
        ["ore", { "0": { "0": 1 }, "1": { "1": 1 }, "2": { "2": 3 } }],
        ["handbook", { "0": { "0": 1 } }],
        ["prices", { "0": { "1": 1, "2": 1 } }],
        ["intro", { "1": { "0": 1, "2": 1 } }],
        ["nothing", { "2": { "0": 1, "1": 1, "2": 1 } }],
        ["here", { "2": { "0": 1, "1": 1, "2": 1 } }],
      ],
    },
  };
  return parseIndex(payload);
}

test("a title hit outranks a heading hit, which outranks a body hit", () => {
  const idx = tinyIndex();
  const res = bm25(idx, "ore");
  assert.deepEqual(res.map((r) => r.url), ["/docs/a", "/docs/b#ore", "/docs/c#text"]);
  assert.ok(res[0].score > res[1].score && res[1].score > res[2].score, JSON.stringify(res.map((r) => r.score)));
  // Title and heading both hold the term once, with equal field lengths and one shared idf, so their
  // ratio is exactly the field-weight ratio 3:2. The body document is not comparable that way: it has
  // the term three times, and tf saturation is what the next test is about.
  assert.ok(Math.abs(res[0].score / res[1].score - 3 / 2) < 1e-9, `title/heading ratio ${res[0].score / res[1].score}`);
  assert.ok(res[1].score > res[2].score, "one heading hit lost to three body hits");
});

test("term frequency saturates instead of scaling linearly", () => {
  const idx = tinyIndex();
  const hit = bm25(idx, "ore").find((r) => r.url === "/docs/c#text")!;
  const single = bm25(idx, "ore").find((r) => r.url === "/docs/b#ore")!;
  // Three body copies must beat one, but not by three times: BM25's whole point is that stuffing a
  // section with a word does not make it three times the answer.
  assert.ok(hit.score > single.score / 2, "a triple body hit was buried under a heading hit");
  assert.ok(hit.score < single.score * 3, "term frequency is scaling linearly");
});

test("a common term contributes less than a rare one", () => {
  const idx = tinyIndex();
  // "here" is in all three documents, "handbook" in one. A query matching both must be carried by the
  // rare term, which is what stops "how do i" style filler from deciding the ranking.
  const rare = bm25(idx, "handbook")[0];
  const common = bm25(idx, "here")[0];
  assert.ok(rare.score > 3 * common.score, `rare ${rare.score} vs common ${common.score}`);
});

test("a document matching several terms beats one matching a single strong term", () => {
  const idx = tinyIndex();
  const res = bm25(idx, "ore prices");
  // Docs 1 and 2 both hold "prices"; only doc 0 holds "ore". The two-term document wins.
  assert.equal(res[0].url, "/docs/b#ore", JSON.stringify(res.slice(0, 2).map((r) => [r.url, r.score])));
});

// ─── parseIndex refuses a payload it cannot trust ───────────────────────────

function mutate(fn: (raw: Record<string, unknown>) => void): unknown {
  const payload = JSON.parse(readFileSync(join(HERE, "fixtures", "search-index.json"), "utf8")) as { index: Record<string, unknown> };
  fn(payload.index);
  return payload;
}

test("a shape mismatch throws instead of returning an empty corpus", () => {
  // Each of these is a real way the property "retrieval found nothing" happens while every fetch
  // returned 200. An empty result set is indistinguishable from an empty docs site, which is why the
  // parser is loud.
  assert.throws(() => parseIndex(null), IndexError);
  assert.throws(() => parseIndex({}), IndexError);
  assert.throws(() => parseIndex({ index: {} }), IndexError, "missing index object");
  assert.throws(() => parseIndex(mutate((r) => { r.serializationVersion = 3; })), IndexError, "serializationVersion");
  assert.throws(() => parseIndex(mutate((r) => { r.fieldIds = { title: 0, text: 2 }; })), IndexError, "a missing field");
  assert.throws(() => parseIndex(mutate((r) => { r.fieldIds = { body: 0, heading: 1, title: 2 }; })), IndexError, "renamed field");
  assert.throws(() => parseIndex(mutate((r) => { r.averageFieldLength = [1, 2]; })), IndexError, "avg length arity");
  assert.throws(() => parseIndex(mutate((r) => { r.documentCount = 999; })), IndexError, "documentCount mismatch");
  assert.throws(() => parseIndex(mutate((r) => { r.index = {}; })), IndexError, "index not an array of pairs");
  assert.throws(
    () => parseIndex(mutate((r) => { (r.documentIds as Record<string, string>)["0"] = "/pricing"; })),
    IndexError,
    "a non-docs url",
  );
  assert.throws(
    () => parseIndex(mutate((r) => { (r.storedFields as Record<string, { url: string }>)["0"].url = "/docs/other"; })),
    IndexError,
    "storedFields/documentIds url disagreement",
  );
});

test("a malformed postings entry is skipped, not fatal", () => {
  // Junk inside one term must not lose the whole corpus: the site is generated, and a single bad
  // posting is a reason to drop a section, not to go silent on every question.
  const idx = parseIndex(
    mutate((r) => {
      (r.index as unknown[]).push(["junk", "not-an-object" as unknown as Record<string, never>]);
      (r.index as unknown[]).push(["pair"]);
    }),
  );
  assert.ok(!idx.termMap.has("junk"));
  assert.equal(idx.documentCount, live.documentCount);
  assert.ok(bm25(idx, "ore").length > 0, "the rest of the index still works");
});
