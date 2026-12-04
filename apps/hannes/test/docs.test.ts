import { test } from "node:test";
import assert from "node:assert/strict";
import {
  NO_ANSWER,
  absolutize,
  citeLabel,
  clip,
  normalizeQuestion,
  slackLink,
  stripSlackSyntax,
  tidy,
} from "../src/docs/text.js";
import { runtime } from "../src/runtime.js";
import { PROGRAM } from "../src/config.js";

// The text plumbing shared by the cache key, the citation renderer and the answer pipeline
// (SPEC §5.8). Two properties matter more than the individual rules: a cache key has to be stable
// under re-normalisation, and a citation has to be short enough to read in Slack while resolving to
// the exact anchored section.

test("stripSlackSyntax leaves the words and drops the machinery", () => {
  // Whitespace is left alone here — collapsing is `normalizeQuestion`'s job, and doing it twice would
  // make the two halves disagree about what a cache key is.
  assert.equal(stripSlackSyntax("hey <@U0123456789> what about <#C0123456789|loadout-help>"), "hey   what about  ");
  assert.equal(stripSlackSyntax("<!channel> attention").trim(), "attention");
  // The URL survives, the label does not: the label is what disguises where the link goes.
  assert.equal(stripSlackSyntax("see <https://loadout.dino.icu/docs/prizes|the prizes page>"), "see https://loadout.dino.icu/docs/prizes");
  const plain = stripSlackSyntax("a :pinwheel: of **bold** and `code`");
  assert.doesNotMatch(plain, /[*_:`]/, `markup survived: ${JSON.stringify(plain)}`);
  assert.deepEqual(plain.split(/\s+/).filter(Boolean), ["a", "of", "bold", "and", "code"]);
  assert.equal(stripSlackSyntax("no markup here"), "no markup here");
});

test("normalizeQuestion is idempotent, because it is a cache key", () => {
  // §5.8: the stored key and the lookup key must agree. If normalising twice differs from
  // normalising once, a reply cached on one path misses on the other and the cache silently does
  // nothing — the failure is invisible except in the hit rate.
  for (const raw of [
    "How much Ore per hour?",
    "<@U0123456789> does the <#C0123456789|loadout> discount stack?",
    "  LOUDOUT   PRIZES??  ",
    "What’s the level cap?",
    "LV.15 hours",
  ]) {
    const once = normalizeQuestion(raw);
    assert.equal(normalizeQuestion(once), once, `not idempotent: ${JSON.stringify(raw)}`);
    assert.equal(once, once.toLowerCase(), "a key that differs only by case is two keys");
    assert.doesNotMatch(once, /\s\s/, "collapsing failed");
    assert.doesNotMatch(once, /[^\p{L}\p{N}\s]/u, "punctuation survived into the key");
  }
  assert.equal(normalizeQuestion("How much Ore per hour?"), normalizeQuestion("  how much   ore PER hour!! "));
});

test("normalisation keeps the words the index stores", () => {
  // No stemming, no stopwords: the corpus was built without them, so a "tidied" query that drops
  // "the" or folds "hours" to "hour" stops matching.
  assert.equal(normalizeQuestion("what is the hours target"), "what is the hours target");
  assert.equal(normalizeQuestion("discounts"), "discounts", "a plural was stemmed");
});

test("absolutize prefixes the configured docs origin exactly once", () => {
  assert.equal(absolutize("/docs/prizes"), `${runtime.docs.baseUrl}/docs/prizes`);
  assert.equal(absolutize("docs/prizes"), `${runtime.docs.baseUrl}/docs/prizes`);
  assert.equal(absolutize("https://loadout.dino.icu/docs/prizes"), "https://loadout.dino.icu/docs/prizes");
  assert.ok(!absolutize("/docs/prizes").includes("//docs"), "the join doubled a slash");
  assert.equal(absolutize("/docs/prizes").replace(/^https:\/\//, ""), `${PROGRAM.site.replace(/^https:\/\//, "")}/docs/prizes`);
});

test("citeLabel is the short form a human reads, and it names the section", () => {
  assert.equal(citeLabel("/docs/progress#work"), "progress#work");
  assert.equal(citeLabel("/docs/prizes"), "prizes");
  assert.equal(citeLabel("https://loadout.dino.icu/docs/faq#is-research-mode-a-fifth-track"), "faq#is-research-mode-a-fifth-track");
  // A page root has nothing else to show, so it says what it is instead of rendering an empty link.
  assert.equal(citeLabel("/docs"), "overview");
  assert.ok(citeLabel("/docs/prizes#catalog").length < 40, "a citation label that wraps looks broken in Slack");
});

test("slackLink renders Slack mrkdwn with the label defaulting to the cite label", () => {
  assert.equal(slackLink("/docs/prices"), `<${runtime.docs.baseUrl}/docs/prices|prices>`);
  assert.equal(slackLink("/docs/prices", "pricing"), `<${runtime.docs.baseUrl}/docs/prices|pricing>`);
  const link = slackLink("/docs/progress#xp");
  assert.match(link, /^<https:\/\/[^|]+\|[^|>]+>$/, `not a single well-formed mrkdwn link: ${link}`);
});

test("tidy makes text block-kit safe", () => {
  assert.equal(tidy("a\n\n\n\nb"), "a\n\nb");
  assert.equal(tidy("line   \nnext"), "line\nnext");
  assert.equal(tidy("\n\n  padded  \n\n"), "padded");
  assert.equal(tidy("single"), "single");
});

test("clip cuts on a word boundary and says so", () => {
  const text = "The requisition ticket is ten percent off the base price of a laptop.";
  assert.equal(clip(text, text.length), text, "short text must pass through untouched");
  const cut = clip(text, 40);
  assert.ok(cut.length <= 41, `clip overshot: ${cut.length}`);
  assert.ok(cut.endsWith("…"), "a clipped string must look clipped");
  assert.ok(text.startsWith(cut.slice(0, -1)), "clip invented characters");
  {
    // The character just past the cut, in the original, has to be a space: that is what "never
    // mid-token" means. Matching the returned string's shape would pass on any last word.
    const body = cut.slice(0, -1);
    assert.ok(/\s/.test(text[body.length] ?? " "), `cut mid-word at ${JSON.stringify(body)}`);
  }
  // A string with no spaces at all still has to come back bounded rather than full length.
  const long = "a".repeat(500);
  assert.ok(clip(long, 50).length <= 51);
});

test("NO_ANSWER is a sentinel, not something a model can type", () => {
  // The answer path treats it as "the sections did not contain it". If a plausible sentence equalled
  // it, a model would be able to decline by accident.
  assert.ok(/^[A-Z_]+$/.test(NO_ANSWER), NO_ANSWER);
  assert.doesNotMatch(NO_ANSWER.toLowerCase(), /\s/, "a spaced sentinel is a sentence a model writes");
});
