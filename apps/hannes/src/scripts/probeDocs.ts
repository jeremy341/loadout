import { BRAND, PROGRAM } from "../config.js";
import { FACT_SPECS, extractFacts, unavailableKeys, type PrizeRow } from "../loadout/facts.js";
import { htmlToText, sectionText } from "../docs/html.js";
import { anchorOf, pageOf, parseIndex } from "../docs/bm25.js";

// `npm run docs:probe` — asks the live docs what they currently say, and prints the answer.
//
// This is the check the whole architecture rests on. `check:config` and `check:manifest` prove the
// code is internally consistent, but every number the bot quotes is read out of
// loadout.dino.icu at runtime (SPEC §6.1). If a phrase in FACT_SPECS stops matching, the matching
// calculator starts answering "Not published" — and nothing in the test suite can notice, because
// those tests deliberately run against recorded text so they need no network.
//
// So this runs the *real* extractor against the *real* site and reports what each spec found.
// `reference` is the value the docs held when the spec was written. A mismatch is one of two
// things, and this script cannot tell them apart:
//
//   • the docs changed the number — fine, the bot follows the docs, that is the entire design;
//   • the docs reworded the sentence — not fine, the bot has gone blind to it.
//
// Which is why drift is a warning and a missing fact is a failure.
//
// It is polite by construction: one page per second, the same user-agent the runtime sends, no
// recursive walk, only the pages FACT_SPECS names. It needs no database and no Slack token, so it
// can be run before a deployment exists.

const TIMEOUT_MS = 20_000;
const PAGE_GAP_MS = 1000;

async function polite(url: string, accept: string): Promise<{ status: number; body: string } | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": BRAND.user_agent, Accept: accept },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    return { status: res.status, body: await res.text() };
  } catch (e) {
    console.error(`probe: ${url} → ${(e as Error).message}`);
    return null;
  }
}

/** A cold origin can take a few seconds to answer; one dropped attempt reads as an outage. */
async function withRetry(url: string, accept: string, tries = 2) {
  for (let i = 0; i < tries; i++) {
    const res = await polite(url, accept);
    if (res) return res;
    if (i + 1 < tries) await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  return null;
}

const pad = (s: string, n: number) => (s.length >= n ? s : s + " ".repeat(n - s.length));
let lastAt = 0;
async function paced(url: string, accept: string) {
  const wait = Math.max(0, lastAt + PAGE_GAP_MS - Date.now());
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastAt = Date.now();
  return polite(url, accept);
}

console.log(`\nHannes docs probe · ${PROGRAM.docs} · as ${BRAND.user_agent}`);
console.log("─".repeat(78));

// ─── 1. robots.txt ──────────────────────────────────────────────────────────
//
// The site's rules are the deployer's problem, not this script's: the operator decided to fetch
// politely and to ask for `/docs/` to be allowed (SPEC §7.4). So this reports the state of that ask
// and carries on. Printing it is the point — "we checked, it says Disallow: /" belongs in the build
// notes, not in someone's memory.

const robots = await polite(`${PROGRAM.site}/robots.txt`, "text/plain");
if (!robots) {
  console.log("robots.txt      unreadable — proceeding; nobody has confirmed the crawl rules");
} else if (/^\s*allow:\s*\/docs/im.test(robots.body)) {
  console.log("robots.txt      allows /docs/");
} else if (/^\s*disallow:\s*\/\s*$/im.test(robots.body)) {
  console.log("robots.txt      disallows / for every agent → ask the site owner for `Allow: /docs/` (SPEC §7.4)");
} else {
  console.log("robots.txt      says nothing about /docs/");
}

// ─── 2. the search index ────────────────────────────────────────────────────

const idx = await withRetry(PROGRAM.searchIndex, "application/json");
if (!idx || idx.status !== 200) {
  console.error(`\nprobe FAILED: the search index was not reachable (status ${idx?.status ?? "no response"}).`);
  console.error("Without it Hannes can cite nothing and grounds no number: every calculator answers \"Not published\".");
  process.exit(1);
}
let parsed: ReturnType<typeof parseIndex>;
try {
  parsed = parseIndex(JSON.parse(idx.body));
} catch (e) {
  console.error(`\nprobe FAILED: the search index did not pass parseIndex() — ${(e as Error).message}`);
  console.error("The shape changed. src/docs/bm25.ts must be updated before anything else is trusted.");
  process.exit(1);
}
console.log(`search-index    ${parsed.documentCount} retrievable entries over ${parsed.pageCount} pages · ${(idx.body.length / 1024).toFixed(1)} kB`);

// ─── 3. the facts ───────────────────────────────────────────────────────────
//
// The production path reads section bodies through the store, which wants the index cache and the
// runtime config. Here the same slicing is done by fetching each named page once, so the probe
// exercises exactly the thing that goes stale — the phrases — with no database and no token.

const htmlByPage = new Map<string, string | null>();
async function html(slug: string): Promise<string | null> {
  if (htmlByPage.has(slug)) return htmlByPage.get(slug) ?? null;
  const res = await paced(`${PROGRAM.docs}/${slug}`, "text/html");
  const body = res && res.status === 200 ? res.body : null;
  if (!body) console.warn(`probe: /docs/${slug} → ${res ? `HTTP ${res.status}` : "unreachable"}`);
  htmlByPage.set(slug, body);
  return body;
}

async function bodyFor(url: string): Promise<string> {
  const page = pageOf(url) || "index";
  const anchor = anchorOf(url);
  const doc = await html(page);
  if (!doc) return "";
  // sectionText already falls back to the whole body for an empty anchor; an anchor that has moved
  // must not silently return "", or the probe reports a reworded heading as a vanished number.
  return sectionText(doc, anchor) || htmlToText(doc);
}

const facts = await extractFacts(bodyFor, async (slug) => await html(slug));

const PERCENT = new Set(["discount.lv15", "discount.lv20", "req.percent", "cap.field_only", "cap.with_general", "era.bonus_percent"]);
console.log(`\n${pad("", 2)}${pad("fact", 28)}${pad("read from the docs", 24)}written as`);
let missing = 0;
let drifted = 0;
for (const spec of FACT_SPECS) {
  const entry = facts.values.get(spec.key);
  const raw = entry?.value;
  let shown: string;
  if (raw === null || raw === undefined) shown = "—";
  else if (Array.isArray(raw) && typeof raw[0] === "number") shown = (raw as number[]).join(", ");
  else shown = PERCENT.has(spec.key) && typeof raw === "number" ? `${Math.round(raw * 100)}%` : String(raw);
  const gone = !entry || !entry.available;
  // Compare against the *documented* spelling, which is what `reference` holds.
  const drift = !gone && shown.replace(/\s/g, "") !== spec.reference.replace(/\s/g, "");
  if (gone) missing++;
  else if (drift) drifted++;
  console.log(`${gone ? "✗" : drift ? "~" : "✓"} ${pad(spec.key, 28)}${pad(shown, 24)}${spec.reference}${drift ? "   ← the docs moved, or the sentence was reworded" : ""}`);
}

const catalog: PrizeRow[] = facts.catalog;
console.log(
  `\nprize catalog   ${
    catalog.length
      ? `${catalog.length} rows · ${Math.min(...catalog.map((c) => c.baseOre))}–${Math.max(...catalog.map((c) => c.baseOre))} Ore · ${catalog[0].name} first`
      : "not extracted — /hannes-prize will answer \"Not published\""
  }`,
);

if (missing) {
  console.error(`\nprobe FAILED: ${missing} of ${FACT_SPECS.length} facts could not be read from the live docs.`);
  for (const key of unavailableKeys(facts)) console.error(`  • ${key} — ${facts.values.get(key)?.url}; its calculator will answer "Not published"`);
  console.error("\nEither the sentence really changed (update the phrase in src/loadout/facts.ts) or the page moved (update its url).");
  process.exit(1);
}

console.log(
  `\nprobe OK — all ${FACT_SPECS.length} facts read${drifted ? `, ${drifted} differ from the value written into the spec (informational: the docs are authoritative)` : ""}.`,
);
console.log(`Index hash: ${facts.indexHash || "n/a"} · extracted ${new Date(facts.extractedAt).toISOString()}`);
