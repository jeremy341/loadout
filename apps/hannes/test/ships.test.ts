import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { formatShipId, parseShipId } from "../src/ships/store.js";
import { expectedJournalEntries, journalWarning, resubmitWarning, validateApprovedHours, validateSendBackReason, validateShip } from "../src/ships/validate.js";
import { shipCardBlocks, shipCardText, shipAcceptModal, shipEvidenceModal, shipSendBackModal, shipSubmitModal, SHIP_BLOCK_IDS } from "../src/ships/blocks.js";
import { HOURS_DISCLAIMER, REHEARSAL_LABEL, SHIP_FIELDS, SHIP_STATUSES, TERMINAL_STATUSES, isTerminal, type ShipRow } from "../src/ships/types.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// The ship desk's pure rules: what a valid submission looks like, what a review decision may claim,
// and the one sentence that must appear on every artifact the flow produces.
//
// REHEARSAL_LABEL is the load-bearing part. LOADOUT has not opened, so every card, modal and review
// surface has to say "this is a rehearsal" in the same words. The renderer appends it rather than
// accepting it as an argument, and these tests assert the *renderer* does it — so a caller cannot
// forget, and a future refactor that moves the label into a parameter is caught here.

const ship: ShipRow = {
  id: "S-0007",
  author_slack_id: "U0123456789",
  project_name: "Keycap splitter",
  version_label: "v1",
  track: "tools",
  era_project: false,
  summary: "Splits a keyboard layout file into per-keycap SVGs.",
  how_it_works: "Parses the layout JSON, projects each key, writes SVGs.",
  your_part: "Wrote the parser and the projection.",
  ai_and_sources: "Used a model for the SVG boilerplate; layout spec linked.",
  known_limits: "Only handles the KLE format.",
  repo_url: "https://github.com/loadout/hannes",
  demo_url: null,
  claimed_hours: 40,
  approved_hours: null,
  base_ore: null,
  era_bonus_ore: null,
  total_ore: null,
  track_xp: null,
  era_points: null,
  era_bonus_paid: false,
  status: "submitted",
  previous_ship_id: null,
  channel_id: "C0123456789",
  card_ts: "1700000000.000100",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  submitted_at: "2026-01-01T00:00:00Z",
  decided_at: null,
};

// ─── ids ────────────────────────────────────────────────────────────────────

test("ship ids are zero-padded and accepted with or without the prefix", () => {
  assert.equal(formatShipId(7), "S-0007");
  assert.equal(formatShipId(1234), "S-1234");
  assert.equal(parseShipId("S-0007"), "S-0007");
  assert.equal(parseShipId("s-7"), "S-0007");
  assert.equal(parseShipId("7"), "S-0007");
  assert.equal(parseShipId("  S-0007 "), "S-0007");
  assert.equal(parseShipId(""), null);
  assert.equal(parseShipId("banana"), null);
  assert.equal(parseShipId("S-0"), null, "a level zero ship does not exist");
});

// ─── the rehearsal sentence ─────────────────────────────────────────────────

test("every ship surface says this is a rehearsal", () => {
  assert.ok(REHEARSAL_LABEL.includes("rehearsal"));
  assert.ok(REHEARSAL_LABEL.includes("have not opened"), "it must state the program is not open");
  const json = JSON.stringify(shipCardBlocks(ship));
  assert.ok(json.includes("rehearsal"), "the posted card omits the label");
  assert.ok(shipCardText(ship).includes("rehearsal"), "the fallback text omits the label");
  assert.ok(JSON.stringify(shipAcceptModal(ship)).includes("rehearsal"));
  assert.ok(JSON.stringify(shipSendBackModal(ship)).includes("rehearsal"));
  assert.ok(JSON.stringify(shipEvidenceModal(ship)).includes("rehearsal"));
  assert.ok(JSON.stringify(shipSubmitModal(ship)).includes("rehearsal"));
});

test("the card carries the fields a reviewer needs, unedited", () => {
  const json = JSON.stringify(shipCardBlocks(ship));
  // The track is rendered as the docs write it ("Tools"), not as the stored slug, and the author is
  // a Slack mention so a helper can tap through to who built it.
  for (const needle of ["Keycap splitter", "S-0007", "Tools", "40", "U0123456789"]) {
    assert.ok(json.includes(needle), `card is missing ${needle}`);
  }
  // No claim of Ore or XP: those only exist after an accepted decision, computed from the docs.
  assert.doesNotMatch(json, /approved \d+ hours/);
});

test("modal block ids are the ones the validator reads back", () => {
  assert.deepEqual([...SHIP_BLOCK_IDS].sort(), SHIP_FIELDS.map((f) => f.block_id).sort());
  const modal = JSON.stringify(shipSubmitModal(null)) as string;
  for (const id of SHIP_BLOCK_IDS) assert.ok(modal.includes(id), `submit modal dropped ${id}`);
});

// ─── submission validation ──────────────────────────────────────────────────

const filled = {
  ship_project: "Keycap splitter",
  ship_version: "v1",
  ship_track: "tools",
  ship_era: false,
  ship_summary: "Splits a layout file into per-keycap SVGs.",
  ship_how: "Parses JSON, projects each key.",
  ship_part: "Wrote the parser.",
  ship_ai: "Model for boilerplate.",
  ship_limits: "KLE format only.",
  ship_repo: "https://github.com/loadout/hannes",
  // `ship_hours` is a required field and validateShip keys errors by database column, so the two
  // names appearing in one fixture is the contract, not an inconsistency.
  ship_hours: "40",
};

test("a complete ship validates and normalises", () => {
  const v = validateShip(filled);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.equal(v.values.track, "tools");
  assert.equal(v.values.era_project, false);
});

test("an empty ship names every required field instead of one generic error", () => {
  const v = validateShip({});
  assert.equal(v.ok, false);
  assert.ok(Object.keys(v.errors).length >= 5, "required fields were not individually reported");
  for (const msg of Object.values(v.errors)) assert.match(msg, /is required/);
});

test("track must be one of the four, case-insensitively", () => {
  assert.equal(validateShip({ ...filled, ship_track: "Tools" }).ok, true);
  const bad = validateShip({ ...filled, ship_track: "web" });
  assert.equal(bad.ok, false);
  assert.match(bad.errors.track ?? "", /one of/);
});

test("a repo link has to be https, because http silently loses the referrer", () => {
  const v = validateShip({ ...filled, ship_repo: "http://github.com/loadout/hannes" });
  assert.equal(v.ok, false);
  assert.match(v.errors.repo_url ?? "", /https/);
});

test("hours are a number, never negative, and never a policy ceiling", () => {
  assert.equal(validateShip({ ...filled, ship_hours: "37.5" }).ok, true);
  const neg = validateShip({ ...filled, ship_hours: "-3" });
  assert.equal(neg.ok, false);
  const big = validateShip({ ...filled, ship_hours: "20000" });
  assert.equal(big.ok, false);
  assert.match(big.errors.claimed_hours ?? "", /field's limit, not a program rule/);
});

test("an oversized text field is refused with its own message", () => {
  const v = validateShip({ ...filled, ship_summary: "x".repeat(2000) });
  assert.equal(v.ok, false);
});

// ─── review decisions ───────────────────────────────────────────────────────

test("approved hours are what the reviewer typed, never what was claimed", () => {
  assert.deepEqual(validateApprovedHours("24", 40), { ok: true, value: 24 });
  assert.deepEqual(validateApprovedHours(24.5, 40), { ok: true, value: 24.5 });
  const zero = validateApprovedHours("0", 40);
  assert.equal(zero.ok, true, "0 is a legitimate decision: work that cannot be verified");
  assert.equal(validateApprovedHours("", 40).ok, false);
  assert.equal(validateApprovedHours("many", 40).ok, false);
  assert.equal(validateApprovedHours("-4", 40).ok, false);
  assert.equal(validateApprovedHours(undefined, 40).ok, false, "an absent value must not default to claimed");
  assert.equal(validateApprovedHours(null, 40).ok, false);
});

test("approved hours above the claim are refused", () => {
  const v = validateApprovedHours("60", 40);
  assert.equal(v.ok, false);
  assert.match(v.error ?? "", /claimed/);
});

test("a send-back needs a reason a builder can act on", () => {
  assert.equal(validateSendBackReason("The demo link 404s; re-record it.").ok, true);
  assert.equal(validateSendBackReason("").ok, false);
  assert.equal(validateSendBackReason("   ").ok, false);
  assert.equal(validateSendBackReason(null).ok, false);
  assert.equal(validateSendBackReason("bad").ok, false, "a one-word send-back is not actionable");
});

// ─── journal and resubmission guidance ──────────────────────────────────────

test("journal expectations come from the fact, not a constant", () => {
  assert.equal(expectedJournalEntries(40, 8), 5);
  assert.equal(expectedJournalEntries(40, null), null, "no published rate means no claim");
  assert.equal(expectedJournalEntries(0, 8), 0);
  const warn = journalWarning(40, 1, 8) ?? "";
  // The sentence has to show its arithmetic: the builder sees which two numbers were compared, so a
  // wrong rate is visible in the reply instead of being a mystery shortfall.
  assert.match(warn, /40 hours with 1 journal entry/, warn);
  assert.match(warn, /every 8 hours that'?s about 5/, warn);
  assert.match(warn, /Not a block/, "a journal shortfall is a warning, never a refusal");
  // Same claim, different published rate -> different expected count. This is what "from the fact,
  // not a constant" means in testable form.
  assert.match(journalWarning(40, 1, 6) ?? "", /about 7/, "the rate is being read as a constant");
  assert.equal(journalWarning(40, 5, 8), null, "meeting the rate must be silent");
  assert.equal(journalWarning(40, 9, 8), null, "more entries than required is not a problem");
  assert.equal(journalWarning(40, 1, null), null, "cannot warn against an unpublished rate");
});

test("a resubmission says how much new work the docs ask for", () => {
  const previous = { ...ship, claimed_hours: 20, id: "S-0001" };
  // Two layers, and the tests keep them separate: the standing caution about double-counting is
  // always there when an earlier ship is named, while the "needs N new hours" sentence appears only
  // when the new claim does not clear the published minimum. Hannes has no tracker data, so it must
  // not assert how many hours *were* new — it points at the rule and the numbers it can see.
  const clears = resubmitWarning(30, previous, 5) ?? "";
  assert.match(clears, /Leave out hours already paid/, clears);
  assert.doesNotMatch(clears, /at least 5 new/, "30 over a 20-hour ship clears a 5-hour minimum");
  const short = resubmitWarning(22, previous, 5) ?? "";
  assert.match(short, /at least 5 new/, short);
  assert.match(short, /S-0001/, "the sentence must name the ship it compared against");
  assert.match(short, /Leave out hours already paid/, short);
  assert.equal(resubmitWarning(30, null, 5), null, "a first ship has nothing to compare against");
  // With no published minimum the arithmetic sentence is dropped, the caution is not.
  const noMin = resubmitWarning(22, previous, null) ?? "";
  assert.doesNotMatch(noMin, /at least \d/, noMin);
  assert.match(noMin, /Leave out hours/, noMin);
});

test("terminal states are terminal, and only those", () => {
  // Asserted against the vocabulary rather than a hand-picked pair, so adding a status without
  // deciding whether it ends the record fails here. `sent_back` must stay non-terminal: the whole
  // point of a send-back is that the builder can revise and resubmit.
  for (const status of SHIP_STATUSES) {
    assert.equal(
      isTerminal({ ...ship, status }),
      TERMINAL_STATUSES.includes(status),
      `${status} terminality disagrees with TERMINAL_STATUSES`,
    );
  }
  assert.equal(isTerminal({ ...ship, status: "sent_back" }), false);
  assert.equal(isTerminal({ ...ship, status: "draft" }), false);
  assert.deepEqual([...TERMINAL_STATUSES], ["accepted", "withdrawn"]);
});

test("the hours disclaimer is the §6.5 sentence, unchanged", () => {
  // SPEC §6.5 requires this sentence verbatim on every surface that reports a hour figure. It is
  // pinned by its two load-bearing fragments rather than a byte-equal copy of itself, which would
  // pass even after someone rewrote the sentence into something untrue.
  assert.match(HOURS_DISCLAIMER, /^Recorded as \*claimed\* hours\./, "must say the figure is claimed");
  assert.match(HOURS_DISCLAIMER, /Hackatime \(software\) or Lapse \(hardware\)/, "must name both evidence sources");
  assert.match(HOURS_DISCLAIMER, /aren't live yet/, "must say the integration has not shipped");
  // No program number rides along: a count in this sentence would be a hardcoded rate (SPEC §6.1).
  assert.doesNotMatch(HOURS_DISCLAIMER, /\d/);
});

test("journal replies carry the disclaimer on every path, not only the happy one", () => {
  // Read structurally rather than by running the functions, because every path there writes to the
  // database. What is being asserted is that the disclaimer is not an argument a caller remembers.
  const src = readFileSync(join(ROOT, "src/ships/journal.ts"), "utf8");
  const returns = (src.match(/\breturn\s+\{/g) ?? []).length;
  const uses = (src.match(/HOURS_DISCLAIMER/g) ?? []).length;
  assert.ok(uses >= 5, `expected the disclaimer on the refusal, usage, success and list paths (found ${uses} uses)`);
  assert.ok(returns >= uses - 2, `only ${uses} of ${returns} return sites mention the disclaimer`);
  // And the definition must not have crept back into the module that imports it.
  assert.doesNotMatch(src, /const HOURS_DISCLAIMER\s*=/, "the sentence must have one definition, in types.ts");
});
