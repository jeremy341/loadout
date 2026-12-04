import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseIndex } from "../src/docs/bm25.js";
import { startHere } from "../src/loadout/advisor.js";
import { PROJECT_TYPE_URLS, FOUR_FIELDS_URL, ONE_TRACK_URL, RESEARCH_MODE_URL, RESEARCH_FAQ_URL } from "../src/loadout/tracks.js";
import { BLOCKED_PATHS, KNOWN_DOC_PAGES } from "../src/config.js";
import { absolutize, citeLabel, slackLink } from "../src/docs/text.js";

// Every link in a reply is a promise about the site (SPEC §3.9 C16: "never emit a link that 404s").
// A doc page can be renamed or an anchor reworded without any code changing, and the bot keeps
// citing the old one — the failure is invisible to a unit test that only checks the string is
// non-empty. So the whole corpus of literals in `src/` is resolved against the recorded live index.
//
// This test is the reason `npm run test:record` exists: it is a check against the site's current
// shape, refreshed deliberately, not against a snapshot nobody updates.

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const index = parseIndex(JSON.parse(readFileSync(join(HERE, "fixtures", "search-index.json"), "utf8")));
const urls = new Set(index.byUrl.keys());
const pages = new Set([...index.byUrl.keys()].map((u) => u.split("#")[0]));

/**
 * Literals that are not citations and must not resolve.
 *  - `/docs/` is used as a path prefix and a base-url join in the crawler and the commands.
 *  - `/docs/search-index.json` is the index itself; the crawler explicitly excludes it from pages.
 *  - `/docs/page`, `/docs/page#anchor` are the placeholders in `store.ts`'s doc comment.
 *  - BLOCKED_PATHS are the known 404s, asserted separately below.
 */
const NOT_A_CITATION = new Set(["/docs/", "/docs", "/docs/search-index.json", "/docs/page", "/docs/page#anchor", "/docs/…", "/docs/{slug}", "/docs/slug"]);

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) out.push(...sources(p));
    else if (entry.endsWith(".ts")) out.push(p);
  }
  return out;
}

function citedIn(file: string): string[] {
  // Quoted literals only. A template like `/docs/${slug}` is built at runtime and is checked by the
  // resolver tests, not here.
  const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
  return [...text.matchAll(/["'`](\/docs\/[A-Za-z0-9#/_{}.-]*)["'`]/g)].map((m) => m[1]);
}

test("the recorded index covers exactly the page set SPEC §0.2 lists", () => {
  const live = [...pages].map((p) => p.replace("/docs/", "")).filter(Boolean).sort();
  assert.deepEqual(live, [...KNOWN_DOC_PAGES].sort(), "the docs gained or lost a page — update SPEC §0.2 and config.KNOWN_DOC_PAGES together");
});

test("every /docs/ link in the source resolves in the published index", () => {
  const broken: string[] = [];
  const seen = new Set<string>();
  for (const file of sources(join(ROOT, "src"))) {
    for (const url of citedIn(file)) {
      if (NOT_A_CITATION.has(url) || (BLOCKED_PATHS as readonly string[]).includes(url)) continue;
      seen.add(url);
      const [page, anchor] = url.split("#");
      if (anchor === undefined) {
        if (!pages.has(page)) broken.push(`${relative(ROOT, file)} → ${url} (no such page)`);
        continue;
      }
      // An anchor must exist as an indexed section, not merely on a page: a stale `#old-heading`
      // renders as a link that lands at the top of a long page, which reads as the bot not knowing
      // where its own answer is.
      if (!urls.has(url)) broken.push(`${relative(ROOT, file)} → ${url} (page exists, anchor does not)`);
    }
  }
  assert.ok(seen.size >= 40, `only ${seen.size} citations found — the scanner stopped working`);
  assert.deepEqual(broken, [], `cited links that do not resolve:\n${broken.join("\n")}`);
});

test("the known 404s are still 404s", () => {
  // If the site ever publishes /docs/toolbelt, the block list should go — and this is the test that
  // says so instead of leaving the bot refusing a page it should now cite.
  for (const blocked of BLOCKED_PATHS) {
    assert.equal(pages.has(blocked), false, `${blocked} now exists and is still listed in BLOCKED_PATHS`);
  }
});

test("the links the advisor builds at runtime resolve too", () => {
  // The literal scan above cannot see a URL assembled from a table, and `startHere` is exactly the
  // place where a track name and a page anchor are joined.
  for (const track of ["tools", "systems", "compute", "hardware"] as const) {
    for (const research of [true, false]) {
      for (const guide of startHere(track, research)) {
        const [page, anchor] = guide.url.split("#");
        assert.ok(pages.has(page), `${track}/${research}: unknown page ${page}`);
        if (anchor !== undefined) assert.ok(urls.has(guide.url), `${track}/${research}: ${guide.url} has no such anchor`);
        assert.ok(guide.label.length > 0 && !guide.label.includes(" "), `${guide.url}: a label with spaces breaks mrkdwn`);
      }
    }
  }
  for (const url of Object.values(PROJECT_TYPE_URLS)) assert.ok(urls.has(url), `PROJECT_TYPE_URLS → ${url} does not resolve`);
  for (const url of [FOUR_FIELDS_URL, ONE_TRACK_URL, RESEARCH_MODE_URL, RESEARCH_FAQ_URL]) {
    assert.ok(urls.has(url), `${url} does not resolve`);
  }
});

test("a citation renders as an absolute link to a real page with a readable label", () => {
  const url = "/docs/prizes#catalog";
  const link = slackLink(url);
  assert.match(link, /^<https:\/\/[^|]+\|prizes#catalog>$/, link);
  assert.equal(citeLabel(url), "prizes#catalog");
  const abs = absolutize(url);
  assert.ok(urls.has(abs.replace(/^https?:\/\/[^/]+/, "")), "the absolute form points at something the index does not have");
  assert.ok(!abs.includes("//docs"), "the origin and the path both kept a slash");
});

test("citations are built from the configured origin, never from a host typed into the source", () => {
  // `absolutize()` exists so a deployment can move the docs. A hardcoded `https://loadout.dino.icu/…`
  // literal in a link builder means the bot keeps citing the old site after the move, and it fails
  // the SPEC §5.6 host check in whichever direction the config is pointed.
  const offenders: string[] = [];
  for (const file of sources(join(ROOT, "src"))) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
      for (const m of line.matchAll(/["'`]https?:\/\/[A-Za-z0-9.-]+\/docs\//g)) offenders.push(`${relative(ROOT, file)}: ${m[0]}`);
    }
  }
  assert.deepEqual(offenders, [], `doc urls built as absolute literals:\n${offenders.join("\n")}`);
});
