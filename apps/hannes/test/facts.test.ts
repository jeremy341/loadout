import { test } from "node:test";
import assert from "node:assert/strict";
import { sectionText } from "../src/docs/html.js";
import { extractFacts, FACT_SPECS, unavailableKeys, type Facts } from "../src/loadout/facts.js";
import { sectionBody, pageHtml, LIVE_FACTS } from "./fixtures/docs.js";

// The fact extractor, run over recorded doc text.
//
// SPEC §6.1's rule is that no program number may be hardcoded, which makes the phrase table in
// `FACT_SPECS` load-bearing: it is the only thing standing between the bot and a wrong number. A
// regex that stops matching is silent — the calculator answers "Not published" and looks like a
// timid bot rather than a broken one. These tests are the tripwire for that, offline; the live
// version of the same tripwire is `npm run docs:probe`.

async function factsFrom(bodies: Record<string, string>, html = ""): Promise<Facts> {
  return extractFacts(async (url) => bodies[url] ?? "", async () => (html ? html : null));
}

test("every documented phrase matches the recorded corpus", async () => {
  const facts = await extractFacts(async (url) => sectionBody(url), async (slug) => (slug === "prizes" ? pageHtml("prizes") : null));
  const gone = unavailableKeys(facts);
  assert.deepEqual(gone, [], `These facts could not be read from the recorded docs: ${gone.join(", ")}`);
});

test("the read values equal the documented ones", async () => {
  const facts = await extractFacts(async (url) => sectionBody(url), async (slug) => (slug === "prizes" ? pageHtml("prizes") : null));
  for (const spec of FACT_SPECS) {
    const hit = facts.values.get(spec.key);
    assert.ok(hit, `${spec.key} was not even attempted`);
    assert.equal(hit.available, true, `${spec.key} unreadable`);
    assert.equal(String(hit.value), String(LIVE_FACTS[spec.key]), `${spec.key} read ${hit.value}, expected ${LIVE_FACTS[spec.key]}`);
  }
});

test("percentages become fractions, counts stay counts", async () => {
  const facts = await extractFacts(async (url) => sectionBody(url), async (slug) => (slug === "prizes" ? pageHtml("prizes") : null));
  // A calculator multiplies by these. 15 meaning "15%" would price a 1,000-Ore item at −15,000.
  assert.equal(facts.values.get("discount.lv15")?.value, 0.15);
  assert.equal(facts.values.get("cap.with_general")?.value, 0.4);
  assert.equal(facts.values.get("req.percent")?.value, 0.1);
  assert.equal(facts.values.get("ore.per_hour")?.value, 10);
  assert.equal(facts.values.get("levels.hours.15")?.value, 178);
  assert.equal(facts.values.get("apple.multiplier")?.value, 1.25);
});

test("the requisition level list is parsed as numbers, not as one string", async () => {
  const facts = await factsFrom({ "/docs/requisitions#how-you-earn-one": sectionBody("/docs/requisitions#how-you-earn-one") });
  assert.deepEqual(facts.values.get("req.levels")?.value, [5, 8, 11, 15, 18, 20]);
});

test("an HTML-encoded apostrophe does not hide a fact", async () => {
  // The real regression this guards end to end: the live page carries `That&#x27;s six per track.`,
  // a decoder that only handled decimal entities left the sequence literal, and
  // /that'?s\s+(six|\d+)\s+per\s+track/ matched nothing — so /hannes-requisition answered "Not
  // published" about a rule printed in plain sight. The extractor is fed *decoded* text, so this
  // goes through the decoder on purpose.
  const page = `<article><h2 id="how-you-earn-one">How you earn one</h2><p>Each track awards a Requisition at LV.5, LV.8, LV.11, LV.15, LV.18 and LV.20. That&#x27;s six per track.</p></article>`;
  const decoded = sectionText(page, "how-you-earn-one");
  assert.match(decoded, /That's six/, "the decoder left a hex entity in the text");
  const facts = await factsFrom({ "/docs/requisitions#how-you-earn-one": decoded });
  assert.equal(facts.values.get("req.count_per_track")?.value, 6);
});

test("a reworded page yields unavailable, never a default", async () => {
  const facts = await factsFrom({
    "/docs/progress#work": "Ore is the currency. You earn it by doing things.",
    "/docs/progress#xp": "",
  });
  assert.equal(facts.values.get("ore.per_hour")?.available, false);
  assert.equal(facts.values.get("ore.per_hour")?.value, null);
  assert.equal(facts.values.get("xp.per_hour")?.available, false);
  // Nothing invented: a missing page yields no number anywhere in the table.
  for (const [, v] of facts.values) if (v.available) assert.notEqual(v.value, undefined);
});

test("a number embedded in other digits is not harvested", async () => {
  // `Every approved hour earns 10 Ore` must not be satisfied by a sentence containing "2010" or by
  // a different unit — the phrase is anchored on purpose.
  const facts = await factsFrom({ "/docs/progress#work": "In 2010 the pilot paid 25 Ore per week for volunteers." });
  assert.equal(facts.values.get("ore.per_hour")?.available, false);
});

test("word numbers are read, because the docs write \"five\" and \"eight\"", async () => {
  const facts = await factsFrom({
    "/docs/shipping#versions": "A resubmission needs at least five new approved hours.",
    "/docs/tracking#tracked-journaled-and-approved-work": "Write a journal entry for every eight hours.",
  });
  assert.equal(facts.values.get("ship.resubmit_min_hours")?.value, 5);
  assert.equal(facts.values.get("journal.hours_per_entry")?.value, 8);
});

test("a non-positive capture is treated as no match", async () => {
  const facts = await factsFrom({ "/docs/progress#work": "Every approved hour earns 0 Ore until the program opens." });
  assert.equal(facts.values.get("ore.per_hour")?.available, false, "0 is not a rate to price with");
});

test("the prize catalog is read from table markup, not flattened text", async () => {
  const facts = await factsFrom({}, pageHtml("prizes"));
  assert.ok(facts.catalog.length >= 3, `expected catalog rows, got ${facts.catalog.length}`);
  for (const row of facts.catalog) {
    assert.ok(row.name.length > 0);
    assert.ok(Number.isFinite(row.baseOre) && row.baseOre > 0, `${row.name} has no usable price`);
  }
});

test("FACT_SPECS carries a url and a reference for every key", () => {
  // The `reference` field is the drift signal the probe and the tests above compare against; a
  // spec without one cannot be checked.
  const seen = new Set<string>();
  for (const spec of FACT_SPECS) {
    assert.ok(spec.key && spec.url && spec.phrase, `${spec.key} is incomplete`);
    assert.ok(typeof spec.reference === "string" && spec.reference.length, `${spec.key} has no documented reference`);
    assert.ok(!seen.has(spec.key), `duplicate fact key ${spec.key}`);
    seen.add(spec.key);
  }
});
