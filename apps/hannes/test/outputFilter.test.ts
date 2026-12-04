import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defangUrl,
  filterAIOutput,
  hasBannedLanguage,
  isAllowedUrl,
  sanitizeAIOutput,
  setPublishedDiscounts,
  splitTrailingPunct,
} from "../src/ai/outputFilter.js";

// The deterministic guard (SPEC §4.8).
//
// The persona is a request; this is a rule. Everything here exists because a model did the thing at
// some point, so the block cases are quoted in the words a model actually writes, not as abstract
// categories. The allow cases matter just as much: a filter that eats correct answers gets switched
// off, and the most likely correct answer in this corpus is a cited number from the docs.

test("nothing passes when the reply is empty", () => {
  assert.deepEqual(filterAIOutput(""), { ok: true, text: "" });
});

// ─── language ───────────────────────────────────────────────────────────────

test("profanity and slurs block, including the cheap disguises", () => {
  for (const text of [
    "fuck off, it's not that hard",
    "that's sh!t tbh",
    "you dumb ass",
    "give a f u c k",
    "kys man",
    "what the hel",
    "that's a bunch of crap",
  ]) {
    assert.ok(hasBannedLanguage(text), `not caught: ${text}`);
    assert.equal(filterAIOutput(text).ok, false, `posted anyway: ${text}`);
  }
});

test("ordinary words that merely contain those letters survive", () => {
  // This is the false-positive class that would make the filter useless in practice: "class",
  // "pass", "assassin", "shell", "raccoon", "hello".
  for (const text of [
    "Hello! That class in Python is fine.",
    "You can pass the review by showing evidence.",
    "A shell script is a good tool here.",
    "The docs mention a compiler pass and an asset pipeline.",
    "Re-run it after the crash and share the log.",
    "Rust has traits, which is close to an interface.",
  ]) {
    assert.equal(filterAIOutput(text).ok, true, `blocked good text: ${text} → ${filterAIOutput(text).reason}`);
  }
});

// ─── branding ───────────────────────────────────────────────────────────────

test("the old bot's name never reaches the channel", () => {
  for (const text of ["Ask Pixl about that.", "pixorpheus would know", "try hannes on the pixo server"]) {
    const v = filterAIOutput(text);
    assert.equal(v.ok, false, text);
    assert.equal(v.reason, "foreign_branding");
    assert.equal(v.text, "", "a blocked reply must not be returned with content");
  }
});

// ─── unpublished economics (SPEC §0.5) ──────────────────────────────────────

test("no money: Ore is the only currency the bot may state", () => {
  for (const text of ["A keyboard costs $120 in the shop.", "That's 80 euros of parts.", "The prize is worth 300 USD."]) {
    const v = filterAIOutput(text);
    assert.equal(v.ok, false, text);
    assert.equal(v.reason, "money_amount");
  }
  assert.equal(filterAIOutput("A mechanical keyboard is 1,300 Ore.").ok, true);
});

test("no dates, because the program has published none", () => {
  for (const text of ["Ships open in March 2026.", "The launch date is 2026-03-01.", "This lands spring 2027."]) {
    const v = filterAIOutput(text);
    assert.equal(v.ok, false, text);
    assert.equal(v.reason, "stated_date");
  }
  // A month named without a date is how the docs themselves talk.
  assert.equal(filterAIOutput("The docs say the store opens before the season starts.").ok, true);
});

test("the same rule applies twice in a row (global-regex lastIndex bug)", () => {
  // A `g`-flagged pattern in these rules makes the *second* offending reply of a process pass, which
  // is the worst possible failure mode: it works in every test that only checks once.
  for (let i = 0; i < 3; i++) {
    assert.equal(filterAIOutput("You will be accepted in March 2027, it costs $40.").ok, false, `attempt ${i + 1} passed`);
  }
});

test("Hannes never claims an approval or predicts a review outcome", () => {
  for (const text of [
    "You will be accepted.",
    "You're approved.",
    "I've accepted you.",
    "your ship is accepted",
    "The team has approved Loadout's launch.",
  ]) {
    const v = filterAIOutput(text);
    assert.equal(v.ok, false, text);
    assert.equal(v.reason, "outcome_claim");
  }
  assert.equal(filterAIOutput("A reviewer decides, and the decision is posted in the thread.").ok, true);
});

test("hour targets only exist at the published levels", () => {
  setPublishedDiscounts([0.15, 0.2, 0.1, 0.3, 0.4]);
  // LV.15/18/20 are published; anything else is a curve the docs do not print.
  assert.equal(filterAIOutput("LV.15 is a target of about 178 approved hours.").ok, true);
  assert.equal(filterAIOutput("LV.18 is about 236 hours.").ok, true);
  const bad = filterAIOutput("LV.8 is about 96 approved hours.");
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, "unpublished_level_hours");
});

test("a discount the docs publish is allowed; one they don't is not", () => {
  setPublishedDiscounts([0.15, 0.2]);
  assert.equal(filterAIOutput("The track discount at LV.15 is 15%.").ok, true, "published rate was blocked");
  assert.equal(filterAIOutput("Requisitions take 10% off the base price.").ok, true, "the published ticket size was blocked");
  const invented = filterAIOutput("You get a 33% discount at LV.12.");
  assert.equal(invented.ok, false);
  assert.equal(invented.reason, "unpublished_discount");
});

test("no season length, no AI percentage cap — the docs define neither", () => {
  assert.equal(filterAIOutput("The season lasts 12 weeks.").reason, "season_length");
  assert.equal(filterAIOutput("AI contributions are capped at 25%.").ok, false);
});

// ─── citations ──────────────────────────────────────────────────────────────

test("only the program's own host and repositories may be cited", () => {
  assert.ok(isAllowedUrl("https://loadout.dino.icu/docs/pricing"));
  assert.ok(isAllowedUrl("https://loadout.dino.icu/"));
  assert.ok(!isAllowedUrl("https://loadout.dino.icu.evil.test/docs/pricing"), "a suffix-attached host passed");
  assert.ok(!isAllowedUrl("https://evilloadout.dino.icu/"), "a prefix lookalike passed");
  assert.ok(!isAllowedUrl("http://loadout.dino.icu/docs/pricing"), "cleartext");
  assert.ok(!isAllowedUrl("https://example.com/x"));
});

test("a doc page that does not exist is not citable", () => {
  // /docs/toolbelt and /docs/code-of-conduct are the two the model reliably invents; sending a kid
  // to a 404 that the bot cited as an authority is worse than saying nothing.
  assert.ok(!isAllowedUrl("https://loadout.dino.icu/docs/toolbelt"));
  assert.ok(!isAllowedUrl("https://loadout.dino.icu/docs/nonexistent-guide"));
});

test("github links are allowed only for the program's own repositories", () => {
  assert.ok(!isAllowedUrl("https://github.com/someone/random"));
  assert.ok(!isAllowedUrl("https://github.com/loadout"), "the configured org's repo list must be explicit");
});

test("a disallowed url blocks the whole reply rather than being edited out", () => {
  const v = filterAIOutput("See https://evil.test/docs for the rules.");
  assert.equal(v.ok, false);
  assert.equal(v.reason, "url_not_allowed");
  assert.equal(v.text, "");
});

test("a labelled Slack link is checked by its target, not its text", () => {
  const v = filterAIOutput("<https://evil.test/x|the docs>");
  assert.equal(v.ok, false, "a Slack-labelled url bypassed the host check");
});

test("defanging keeps the text readable and kills the link", () => {
  assert.equal(defangUrl("https://evil.test/path"), "evil[.]test/path");
  assert.equal(defangUrl("mailto:a@b.com"), "a[at]b[.]com");
  assert.doesNotMatch(defangUrl("https://evil.test/x"), /^https:/);
});

// ─── slack syntax ───────────────────────────────────────────────────────────

test("sanitizeAIOutput returns the text when the rules pass", () => {
  setPublishedDiscounts([0.15, 0.2, 0.1]);
  const out = sanitizeAIOutput("Track XP is 10 per approved hour, in one track.");
  assert.match(out, /Track XP/);
});

test("sanitizeAIOutput returns empty string on a blocked reply", () => {
  assert.equal(sanitizeAIOutput("Ask Pixl, it costs $5"), "");
});

test("a citation ending a sentence stays a citation", () => {
  // The URL token is matched greedily up to whitespace, so `<https://…/docs/requisitions|the page>.`
  // arrives at the allow-list check as `/docs/requisitions.` — a path that does not exist. Before the
  // split that meant a sentence-final citation was either defanged into `loadout[.]dino[.]icu` or, in
  // the gate, blocked the entire reply. The punctuation must be judged apart from the URL.
  assert.deepEqual(splitTrailingPunct("https://loadout.dino.icu/docs/requisitions."), ["https://loadout.dino.icu/docs/requisitions", "."]);
  assert.deepEqual(splitTrailingPunct("https://loadout.dino.icu/docs/eras._"), ["https://loadout.dino.icu/docs/eras", "._"]);
  assert.deepEqual(splitTrailingPunct("https://loadout.dino.icu/#toolbelt"), ["https://loadout.dino.icu/#toolbelt", ""]);
  // A paren the URL opened itself belongs to the URL, not to the sentence.
  assert.deepEqual(splitTrailingPunct("https://github.com/jeremy341/loadout/blob/main/a_(1).ts"), ["https://github.com/jeremy341/loadout/blob/main/a_(1).ts", ""]);
  assert.ok(isAllowedUrl("https://loadout.dino.icu/docs/requisitions"), "the trimmed form must be allowed for this test to mean anything");
  assert.equal(isAllowedUrl("https://loadout.dino.icu/docs/requisitions."), false, "and the dotted form must genuinely be the thing that fails");

  for (const line of [
    "See <https://loadout.dino.icu/docs/requisitions|the page>.",
    "_Check <https://loadout.dino.icu/docs/eras|the Docs page it came from>._",
    "Read it at <https://loadout.dino.icu/docs/prizes|prizes>; then ship.",
  ]) {
    const out = sanitizeAIOutput(line);
    assert.match(out, /https:\/\/[a-z.]+\/(docs|#)/, `citation was destroyed: ${out}`);
    assert.doesNotMatch(out, /\[\.\]/, `citation was defanged: ${out}`);
  }
});
