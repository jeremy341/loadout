import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SUPPLEMENT, labelFor, matchSupplement, renderSupplement, type SupplementEntry } from "../src/ai/supplement.js";
import { sanitizeAIOutput, isAllowedUrl } from "../src/ai/outputFilter.js";
import { BLOCKED_PATHS, CITATION_HOSTS, PROGRAM } from "../src/config.js";
import { parseIndex } from "../src/docs/bm25.js";

// SPEC §5.7 is the one place Hannes says something the docs do not carry, so the whole contract of
// this module is: never look like a docs answer, never cite a page that does not exist, and never let
// the framing contradict the answer underneath it. The three entries are hand-written prose, which is
// exactly the kind of thing a test can no longer check once nobody reads it — so each rule below is
// asserted against the table, not against a sample.

const HERE = dirname(fileURLToPath(import.meta.url));
const index = parseIndex(JSON.parse(readFileSync(join(HERE, "fixtures", "search-index.json"), "utf8")));
const urls = new Set(index.byUrl.keys());
const pages = new Set([...index.byUrl.keys()].map((u) => u.split("#")[0]));
const spec = readFileSync(join(HERE, "..", "docs", "SPEC.md"), "utf8").replace(/\s+/g, " ");

const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+/, "");
const docsSourced = (e: SupplementEntry) => pathOf(e.verifyUrl).startsWith("/docs/");

test("the supplement exists, and it is the three mechanics the corpus cannot answer", () => {
  assert.deepEqual(SUPPLEMENT.map((e) => e.id).sort(), ["flagship", "season", "toolbelt"]);
  for (const id of ["toolbelt", "flagship"]) {
    // The premise of §5.7 is that these have no docs page. If the site publishes one, the entry should
    // become a citation and this test is what says so.
    assert.equal(pages.has(`/docs/${id}`), false, `/docs/${id} now exists — retire the supplement entry`);
    assert.equal((BLOCKED_PATHS as readonly string[]).includes(`/docs/${id}`), true, `${id} must stay on the never-cite list`);
  }
});

test("every entry is provisional, dated, and points at a page a human can actually open", () => {
  for (const e of SUPPLEMENT) {
    assert.equal(e.provisional, true, `${e.id}: a settled entry would render with no label at all`);
    assert.match(e.lastVerified, /^\d{4}-\d{2}-\d{2}$/, `${e.id}: lastVerified is a maintenance stamp and must be a real date`);
    assert.ok(e.answer.length >= 2, `${e.id}: an entry is a short answer, not a one-liner`);
    assert.ok(e.source.length > 0, `${e.id}: provenance is mandatory`);
    assert.match(e.verifyUrl, /^https:\/\//, `${e.id}: verifyUrl must be absolute — a human has to click it`);
    assert.ok(e.verifyUrl.startsWith(PROGRAM.site), `${e.id}: verifyUrl must come from config, not a host typed into the entry`);
    assert.ok((CITATION_HOSTS as readonly string[]).includes(new URL(e.verifyUrl).hostname), `${e.id}: host is outside the citation allowlist`);
    assert.ok(isAllowedUrl(e.verifyUrl), `${e.id}: the link the label prints would be blocked by the filter`);
  }
});

test("a verifyUrl that claims to be a Docs page is a Docs page that resolves", () => {
  // The label branches on this path: "provisional, quoted from the published part" for a Docs page,
  // "not in the Docs yet" for the landing page. Get the path wrong and the bot tells a builder a
  // citable fact is invented, or an uncitable one is published.
  const fromDocs = SUPPLEMENT.filter(docsSourced);
  const fromSite = SUPPLEMENT.filter((e) => !docsSourced(e));
  assert.ok(fromDocs.length >= 1 && fromSite.length >= 1, "both label branches must have an entry to exercise");
  for (const e of fromDocs) {
    const url = pathOf(e.verifyUrl);
    assert.ok(pages.has(url.split("#")[0]), `${e.id}: ${url} is not a docs page`);
    assert.ok(urls.has(url) || !url.includes("#"), `${e.id}: ${url} has no indexed section`);
  }
  for (const e of fromSite) {
    assert.equal(e.verifyUrl.includes("/docs/"), false, `${e.id}: labelled "not in the Docs" yet points into the Docs`);
  }
});

test("the docs paths named as provenance resolve too", () => {
  // `source` is prose, but a reader copies the path out of it, and §3.9 C16 makes every doc path a
  // promise. The literal scanner in citations.test.ts cannot see them: they sit inside a longer string.
  const cited = SUPPLEMENT.flatMap((e) => [...e.source.matchAll(/\/docs\/[A-Za-z0-9#/_.-]+/g)].map((m) => m[0]));
  assert.ok(cited.length >= 3, "expected the season and flagship entries to name their pages");
  for (const url of cited) {
    const [page, anchor] = url.split("#");
    assert.ok(pages.has(page), `${url}: no such page`);
    if (anchor !== undefined) assert.ok(urls.has(url), `${url}: page exists, anchor does not`);
  }
});

test("no answer line carries a link, a markup token, or a date", () => {
  for (const e of SUPPLEMENT) {
    for (const line of e.answer) {
      assert.equal(line.includes("<"), false, `${e.id}: links belong in the label, never smuggled into a bullet — ${line}`);
      assert.equal(/\d{4}-\d{2}-\d{2}/.test(line), false, `${e.id}: a date in the reply reads as a published schedule (§0.5)`);
      assert.equal(/\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(line), false, `${e.id}: month name — the docs publish none`);
      assert.ok(line.length > 10 && /[.!"]$/.test(line.trim()), `${e.id}: bullet is not a sentence: ${line}`);
    }
  }
});

test("a sentence attributed to the Docs is quoted from the verified record", () => {
  // "The Docs say: …" is the strongest claim this module makes, and the recorded index stores only
  // snippets, so the quote is checked against the human-verified transcript in SPEC §0.5 instead.
  const quotes: string[] = [];
  for (const e of SUPPLEMENT) for (const line of e.answer) for (const m of line.matchAll(/"([^"]{25,})"/g)) quotes.push(m[1]);
  assert.ok(quotes.length >= 1, "the flagship entry quotes the docs verbatim — if that changed, so did this test's premise");
  for (const q of quotes) {
    assert.ok(spec.includes(q.replace(/\s+/g, " ")), `quoted as docs text but not in the verified record: ${q.slice(0, 60)}…`);
  }
});

// ─── the label ──────────────────────────────────────────────────────────────

test("the label branches on where the fact actually came from", () => {
  const toolbelt = labelFor(SUPPLEMENT.find((e) => e.id === "toolbelt")!);
  assert.match(toolbelt, /Not in the Docs yet/, toolbelt);
  assert.match(toolbelt, /landing page/, toolbelt);

  for (const e of SUPPLEMENT.filter(docsSourced)) {
    const label = labelFor(e);
    assert.match(label, /Provisional:/, `${e.id}: ${label}`);
    // The failure this guards is real and was in the shipped text: one blanket label told builders
    // "not in the Docs" underneath a sentence they could open on a Docs page.
    assert.equal(/not in the docs/i.test(label), false, `${e.id}: calls a citable page unpublished — ${label}`);
    assert.ok(label.includes(`Check <${e.verifyUrl}|`), `${e.id}: the label must link the page it names — ${label}`);
  }
});

test("the label is always printed, and a settled entry would print nothing", () => {
  for (const e of SUPPLEMENT) assert.ok(labelFor(e).length > 20, e.id);
  assert.equal(labelFor({ ...SUPPLEMENT[0], provisional: false }), "");
});

test("rendered output is bullets plus a label, and never the maintenance date", () => {
  for (const e of SUPPLEMENT) {
    const out = renderSupplement(e);
    const lines = out.split("\n").filter((l) => l.trim());
    assert.equal(lines.length, e.answer.length + 1, `${e.id}: bullets then one label line, nothing else`);
    assert.deepEqual(lines.slice(0, -1), e.answer.map((a) => `• ${a}`), `${e.id}: every fact renders as a bullet`);
    assert.ok(out.includes(labelFor(e)), `${e.id}: the answer must end with the label`);
    assert.equal(out.includes(e.lastVerified), false, `${e.id}: lastVerified is not for the channel`);
    const last = out.split("\n").pop()!;
    assert.ok(last.startsWith("_") && last.endsWith("_"), `${e.id}: the label is italicised — ${last}`);
  }
  // The fallback branch (a settled entry citing its source line) must still exist and stay honest.
  const settled = renderSupplement({ ...SUPPLEMENT[0], provisional: false });
  assert.match(settled, /Source: LOADOUT landing page/);
});

test("the ticket path can print a supplement answer without the filter eating it", () => {
  // `answerFromDocs` runs every reply through `sanitizeAIOutput` and posts nothing when the result is
  // empty. A curated answer that the deterministic guard rejects is a silent feature loss, and the
  // likeliest cause is the one rule nobody expects to fire on their own prose: a date, or a
  // sentence-final link whose full stop made the path look unresolvable.
  for (const e of SUPPLEMENT) {
    const clean = sanitizeAIOutput(renderSupplement(e));
    assert.ok(clean.length > 0, `${e.id}: the whole answer was blocked`);
    assert.match(clean, /https:\/\/loadout\.dino\.icu/, `${e.id}: the label's link was defanged — a provisional answer with no source reads as an invented one`);
    assert.equal(clean.includes("[.]"), false, `${e.id}: defanged host in the printed reply`);
    assert.equal(clean.includes("<"), false, `${e.id}: raw slack markup survived the filter`);
  }
});

// ─── routing ────────────────────────────────────────────────────────────────

test("the phrasings builders use reach the right entry", () => {
  const cases: [string, string][] = [
    ["what is the toolbelt", "toolbelt"],
    ["Does the Toolbelt pay ore", "toolbelt"],
    ["do I get ore if I use someone else's project", "toolbelt"],
    ["does using a library pay", "toolbelt"],
    ["what is a flagship", "flagship"],
    ["can I get more than six tickets", "flagship"],
    ["is there a general requisition", "flagship"],
    ["how long is a season", "season"],
    ["when does the era end", "season"],
    // Longest match wins, so a question naming two mechanics routes to the more specific one.
    ["does the toolbelt reset each season", "toolbelt"],
  ];
  for (const [q, id] of cases) {
    const norm = q.toLowerCase().replace(/\s+/g, " ").trim();
    assert.equal(matchSupplement(norm)?.id, id, `routing for "${q}"`);
  }
});

test("ordinary docs questions are not answered from the supplement", () => {
  // A false positive here is worse than a miss: retrieval is skipped whenever this matches, so a
  // question the docs *do* answer gets a provisional hand-written note instead of a citation.
  for (const q of [
    "how do i ship a project",
    "how much ore per hour",
    "what are the tracks",
    "do i need a github account",
    "what counts towards approved hours",
    "can i use ai to write my code",
    "what prizes are in the shop",
    "who is on the team",
  ]) {
    assert.equal(matchSupplement(q), null, `should reach the docs, not the supplement: "${q}"`);
  }
});
