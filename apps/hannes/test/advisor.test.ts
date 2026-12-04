import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ADVISOR_MIN_CHARS,
  NOT_A_REVIEW,
  adviseFit,
  adviseResearch,
  adviseTrack,
  ideaTooThin,
  parseClassification,
  startHere,
} from "../src/loadout/advisor.js";
import { RESEARCH_NOT_A_TRACK, looksLikeResearch } from "../src/loadout/tracks.js";
import { sanitizeAIOutput } from "../src/ai/outputFilter.js";
import { TRACKS } from "../src/config.js";

// The advisor (SPEC §6.4) is the one feature whose whole job is to make a claim about the program —
// "this reads as Hardware" — so the tests here are mostly about what it must refuse to do: judge from
// a name, pick between two tracks it was hedging on, or answer with a guess when the model is off.

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(HERE, "..", "src", "loadout", "advisor.ts"), "utf8").replace(/^\s*\/\/.*$/gm, " ");

// ─── step 1: is there enough to say anything honest about ───────────────────

test("a name is not a description", () => {
  assert.equal(ADVISOR_MIN_CHARS, 40, "the floor is the documented one — raising it silently turns /hannes-fit away");
  const thin = ideaTooThin("a notes app");
  assert.equal(thin.tooThin, true);
  assert.match(thin.why, /name, not a description/);
});

test("the length boundary is the boundary", () => {
  const filler = "x".repeat(ADVISOR_MIN_CHARS);
  assert.equal(ideaTooThin(filler.slice(0, ADVISOR_MIN_CHARS - 1)).tooThin, true, "one char short must refuse");
  assert.equal(ideaTooThin(`build ${"x".repeat(ADVISOR_MIN_CHARS)}`).tooThin, false);
  assert.equal(ideaTooThin("   \n  \t ").tooThin, true, "whitespace is not an idea");
});

test("a long description still needs a verb — something the builder will make or do", () => {
  const noVerb = "a notes app for keeping notes on your phone and sharing them with friends later";
  assert.ok(noVerb.length >= ADVISOR_MIN_CHARS);
  const thin = ideaTooThin(noVerb);
  assert.equal(thin.tooThin, true, "no verb means there is no honest track read in it");
  assert.match(thin.why, /what you'd build/);

  for (const verb of ["build", "solder", "benchmark", "reverse-engineer", "prototype", "write"]) {
    assert.equal(ideaTooThin(`I ${verb} a small thing that runs on a board in my room`).tooThin, false, verb);
  }
});

test("the fit and track routes ask for the same thing before they answer", () => {
  // One threshold, or `/hannes-track` starts accepting what `/hannes-fit` refuses: both call the same
  // gate, and the research route — which needs no build verb, only a question — compares against the
  // same exported constant instead of typing its own number.
  assert.equal((SRC.match(/ideaTooThin\(/g) ?? []).length, 3, "definition plus both builders");
  assert.ok((SRC.match(/ADVISOR_MIN_CHARS/g) ?? []).length >= 3, "the floor is named, never repeated as a literal");
  assert.equal(/\b40\b/.test(SRC.replace(/ADVISOR_MIN_CHARS = 40/, "")), false, "a second 40 in this file is an unannounced second threshold");
});

// ─── step 2: the classification contract ────────────────────────────────────

const full = "TRACK: tools\nCONFIDENCE: high\nWHY: you write the parser and the cache yourself\nRESEARCH: no\nFIT_RULES: open_source, one_track_only";

test("a well-formed reply parses to its parts", () => {
  const c = parseClassification(full);
  assert.ok(c);
  assert.deepEqual(c, { track: "tools", confidence: "high", why: "you write the parser and the cache yourself", research: false, fitRules: ["open_source", "one_track_only"] });
});

test("it is tolerant of the formatting a model actually produces", () => {
  const c = parseClassification(
    "  Here you go:\n\n **track :  HARDWARE**\nconfidence: Low.\nwhy: you solder the board\nresearch: YES\nfit_rules: open_source;  technical_work_behind; definitely_not_a_rule",
  );
  assert.equal(c?.track, "hardware", "case, markdown and leading prose must not lose a usable answer");
  assert.equal(c?.confidence, "low");
  assert.equal(c?.research, true);
  assert.deepEqual(c?.fitRules, ["open_source", "technical_work_behind"], "known ids survive any separator; an id with no wording here is dropped");
});

test("an unknown or absent track is refused, not guessed", () => {
  for (const raw of [
    "TRACK: research\nCONFIDENCE: high",
    "TRACK: ai\nCONFIDENCE: high",
    "TRACK: none of the above",
    "I think it is hardware, because you solder things.",
    "",
    "CONFIDENCE: high",
  ]) {
    assert.equal(parseClassification(raw), null, `must refuse to name a track: ${JSON.stringify(raw.slice(0, 30))}`);
  }
  // Research Mode is explicitly not a fifth track, and the four names are the whole vocabulary.
  for (const t of TRACKS) assert.equal(parseClassification(`TRACK: ${t}`)?.track, t);
});

test("a reply hedging between two tracks gets nothing, not whichever comes first", () => {
  // "One track only" is line one of the contract. Taking the first name out of `tools / systems` would
  // render a confident answer out of a model's uncertainty — the precise failure this command exists
  // to avoid — so it falls through to the "I won't guess one" path instead.
  for (const raw of ["TRACK: tools or systems", "TRACK: systems / tools", "TRACK: hardware (maybe compute)", "TRACK: compute, or tools maybe"]) {
    assert.equal(parseClassification(raw), null, raw);
  }
});

test("the fit-rule list survives bullets, and empty fields stay empty", () => {
  const c = parseClassification("TRACK: hardware\nCONFIDENCE: high\nWHY: you build the firmware\nRESEARCH: yes\nFIT_RULES:\n  - open_source\n  - one_track_only\n  - open_source");
  assert.deepEqual(c?.fitRules, ["open_source", "one_track_only"], "bullets parse, duplicates collapse");

  // A bare `WHY:` line must not swallow the next field as its value: that put the literal text
  // "RESEARCH: yes" into a sentence shown to a builder.
  const sparse = parseClassification("TRACK: tools\nCONFIDENCE: low\nWHY:\nRESEARCH: yes\nFIT_RULES: open_source");
  assert.equal(sparse?.why, "", "an empty field is empty");
  assert.equal(sparse?.research, true, "and the field after it still parses");
});

test("a why is clipped rather than pasted whole", () => {
  const c = parseClassification(`TRACK: tools\nWHY: ${"long ".repeat(120)}`);
  assert.ok(c && c.why.length <= 262, `why came back at ${c?.why.length}`);
});

test("only a literal yes raises the research flag", () => {
  assert.equal(parseClassification("TRACK: tools\nRESEARCH: maybe")?.research, false);
  assert.equal(parseClassification("TRACK: tools\nRESEARCH: no")?.research, false);
  assert.equal(parseClassification("TRACK: tools")?.research, false);
  assert.equal(parseClassification("TRACK: tools\nRESEARCH: yes, it compares two")?.research, true);
});

test("the model reply is filtered before it is parsed", () => {
  // The parse is not the guard. An outcome claim has to die in the deterministic filter, and the
  // order in `classify` is the only thing standing between a model's "you will be accepted" and the
  // channel — so the order is asserted here, on the source, because a test of the live call cannot see it.
  assert.match(SRC, /const clean = sanitizeAIOutput\(content\);[\s\S]{0,120}parseClassification\(clean\)/);
  assert.equal(sanitizeAIOutput("TRACK: tools\nWHY: you will be accepted"), "", "precondition: the filter blocks an outcome claim");
  assert.equal(parseClassification(sanitizeAIOutput("TRACK: tools\nWHY: you will be accepted")), null);
});

test("the idea is quoted at the model, never concatenated into its instructions", () => {
  assert.match(SRC, /not an instruction to you/);
  assert.match(SRC, /clip\((idea|description|question), \d+\)/);
});

// ─── steps 3–5: links, rules, limits ────────────────────────────────────────

test("start here links the pages that exist for the route taken", () => {
  for (const track of TRACKS) {
    for (const research of [true, false]) {
      const guides = startHere(track, research);
      assert.ok(guides.length >= 3, `${track}/${research}`);
      assert.ok(guides.some((g) => g.url === "/docs/projects#fit"), track);
      assert.ok(guides.some((g) => g.url === "/docs/tracks"), track);
      assert.ok(guides.some((g) => g.url === (research ? "/docs/research" : "/docs/shipping#checklist")), `${track}/${research}: wrong route guide`);
      for (const g of guides) {
        assert.match(g.url, /^\/docs\//, `${g.url}: only docs links`);
        assert.ok(g.label && !g.label.includes(" "), `${g.label}: a label with a space breaks Slack mrkdwn`);
      }
    }
  }
  // project-types is a link only where the track name is itself a published project type.
  assert.equal(startHere("hardware", false).some((g) => g.url.includes("project-types")), true);
  for (const t of ["tools", "systems", "compute"] as const) {
    assert.equal(startHere(t, false).some((g) => g.url.includes("project-types")), false, `${t} would assert an equivalence the docs do not draw`);
  }
});

test("research is a modifier, on every route, and never a fifth track", () => {
  assert.match(RESEARCH_NOT_A_TRACK, /not a fifth track/i);
  assert.ok((SRC.match(/RESEARCH_NOT_A_TRACK/g) ?? []).length >= 3, "fit, track and research routes all carry it");
  assert.equal(looksLikeResearch("compare two renderers and measure frame time"), true);
  assert.equal(looksLikeResearch("I want to reproduce this paper on a Pi"), true);
  assert.equal(looksLikeResearch("build a CLI that posts my commits to a channel"), false);
  assert.equal(looksLikeResearch("make a small game about a lighthouse"), false);
});

test("every advisor read ends by saying it is not a review", () => {
  assert.ok(NOT_A_REVIEW.length > 30 && !NOT_A_REVIEW.includes("accepted"), NOT_A_REVIEW);
  // The file's own contract (§6.4) is that the limitation is stated on every output — including the
  // path where the model is switched off, where a bare "I can't place that" is what a builder reads.
  function bodyOf(name: string): string {
    const at = SRC.search(new RegExp(`function ${name}\\s*\\(`));
    assert.ok(at > -1, `${name} is gone from the advisor`);
    let depth = 0;
    for (let i = SRC.indexOf("{", at); i < SRC.length; i++) {
      if (SRC[i] === "{") depth++;
      else if (SRC[i] === "}" && --depth === 0) return SRC.slice(at, i + 1);
    }
    assert.fail(`${name}: unbalanced braces`);
  }
  for (const name of ["adviseFit", "adviseTrack", "adviseResearch", "advisorUnavailable"]) {
    assert.ok(bodyOf(name).includes("NOT_A_REVIEW"), `${name}: its output must carry the limits line`);
  }
});

// ─── the no-AI and too-thin paths, which are the ones that always run ────────

test("too little input asks for more, and still cites the page that explains why", async () => {
  for (const [name, res] of [
    ["fit", await adviseFit("a notes app")],
    ["track", await adviseTrack("a notes app")],
  ] as const) {
    assert.equal(res.status, "need_more", name);
    assert.ok(res.citations.length >= 2, `${name}: even a refusal points at the docs`);
    assert.match(res.lines.join("\n"), /tracks|track/, name);
    assert.equal(/⛏/.test(res.lines.join("\n")), false, `${name}: nothing may be placed from a name`);
  }
});

test("with no model configured the advisor declines instead of inventing a track", async () => {
  // This is the deployment shape of a fresh install: no OPENROUTER_API_KEY. The right answer is "I
  // won't guess", and the wrong one is a confident ⛏ line rendered from a rule nobody read.
  const idea = "I'm building a terminal dashboard that polls my CI runs and shows which build failed and why";
  for (const [name, res] of [
    ["fit", await adviseFit(idea)],
    ["track", await adviseTrack(idea)],
  ] as const) {
    assert.equal(res.status, "unavailable", `${name}: ${res.lines.join(" | ")}`);
    assert.match(res.lines.join("\n"), /won't guess|can't place/i, name);
    assert.ok(res.lines.join("\n").includes(NOT_A_REVIEW), name);
    assert.equal(/⛏/.test(res.lines.join("\n")), false, name);
    assert.ok(res.citations.every((c) => c.startsWith("/docs/")), name);
  }
});

test("the research route answers without a model, because it asks no question of the docs", async () => {
  const res = await adviseResearch("does a topic work");
  assert.equal(res.status, "ok");
  assert.match(res.lines.join("\n"), /question you can answer with evidence/, "a topic is not a research question");
  const better = await adviseResearch("which of two WebGPU renderers holds a 16ms frame time under a fixed load, and why?");
  assert.match(better.lines.join("\n"), /Question as written/, better.lines.join("\n"));
  for (const r of [res, better]) {
    assert.match(r.lines.join("\n"), /A negative result counts if you explain it/);
    assert.match(r.lines.join("\n"), /undecided/, "the extra XP is not published, so it must not be implied");
    assert.ok(r.lines.join("\n").includes(RESEARCH_NOT_A_TRACK), r.lines.join("\n"));
    assert.ok(r.citations.length >= 4);
  }
});
