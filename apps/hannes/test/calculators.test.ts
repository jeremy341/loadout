import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calcLevel,
  calcOre,
  calcPrice,
  calcXp,
  discountForLevel,
  fmtHours,
  fmtOre,
  parseHours,
  parsePriceArgs,
  parseTrack,
  priceFrom,
  priceMath,
} from "../src/loadout/calculators.js";
import { _setFactsForTests, _resetFactsForTests } from "../src/loadout/facts.js";
import { factsWith, LIVE_FACTS } from "./fixtures/docs.js";

// The arithmetic, asserted against the worked example the docs themselves print
// (`/docs/pricing#an-example`), not against numbers invented here.
//
// Why this file is strict: a calculator's failure mode is a confident, wrong, cited figure in a
// teenager's hands. "Both discounts come off the base price" is the single easiest thing to get
// backwards — compounding them gives 765 instead of 750 on the documented example, which looks
// plausible. So the example is the first test, and the cap cases are stated as *which* number wins,
// not just that a number appears.

const live = factsWith(LIVE_FACTS, {
  "ore.per_hour": "/docs/progress#work",
  "xp.per_hour": "/docs/progress#xp",
  "levels.max": "/docs/progress#levels",
  "levels.hours.15": "/docs/progress#levels",
  "levels.hours.18": "/docs/progress/levels",
  "levels.hours.20": "/docs/progress#levels",
  "discount.lv15": "/docs/progress#levels",
  "discount.lv20": "/docs/progress#levels",
  "req.percent": "/docs/requisitions#what-one-does",
  "req.min_base_ore": "/docs/requisitions#what-one-does",
  "cap.field_only": "/docs/pricing#how-a-price-is-worked-out",
  "cap.with_general": "/docs/pricing#how-a-price-is-worked-out",
  "era.bonus_percent": "/docs/eras#bonus",
  "era.points_per_hour": "/docs/eras#shared",
  "apple.multiplier": "/docs/prizes#laptops",
});

test.afterEach(() => _resetFactsForTests());

// ─── formatting and parsing ─────────────────────────────────────────────────

test("Ore and hours print with separators and without trailing zeros", () => {
  assert.equal(fmtOre(1234.5), "1,234.5");
  assert.equal(fmtOre(1000), "1,000");
  assert.equal(fmtHours(97.5), "97.5");
  assert.equal(fmtHours(178), "178");
  assert.equal(fmtHours(Number.NaN), "—");
});

/** Narrow the {value}|{error} union without a cast, so a shape change is a type error here too. */
const hours = (i: string | undefined) => {
  const r = parseHours(i);
  return "error" in r ? r.error : r.value;
};
const track = (t: string | undefined) => {
  const r = parseTrack(t);
  return "error" in r ? r.error : r.track;
};

test("hours accept decimals and refuse everything else", () => {
  assert.equal(hours("120"), 120);
  assert.equal(hours("97.5"), 97.5);
  assert.equal(hours("0"), 0);
  assert.equal(hours(""), "missing");
  assert.equal(hours(undefined), "missing");
  assert.equal(hours("three"), "non_numeric");
  assert.equal(hours("1e9"), "non_numeric");
  assert.equal(hours("-5"), "non_numeric");
  assert.equal(hours("12 px"), "non_numeric");
  assert.equal(hours("99999999"), "too_large");
});

test("a track is only accepted when it is one of the four the docs name", () => {
  // /docs/tracks#the-four-fields: Tools, Systems, Compute, Hardware. Nothing else is a track.
  for (const t of ["tools", "systems", "compute", "hardware"]) assert.equal(track(t), t);
  assert.equal(track("Tools"), "tools", "case-insensitive");
  assert.equal(track("  hardware "), "hardware", "trimmed");
  // Research Mode is a modifier, not a fifth track (`/docs/faq#is-research-mode-a-fifth-track`).
  assert.equal(track("research"), "unknown");
  assert.equal(track("web"), "unknown");
  assert.equal(track("games"), "unknown");
  assert.equal(track(""), "missing");
});

// ─── the discount ladder ────────────────────────────────────────────────────

test("discounts exist only at the published anchors", () => {
  assert.deepEqual(discountForLevel(20, live), { value: 0.2 });
  const at15 = discountForLevel(15, live);
  assert.equal("value" in at15 ? at15.value : null, 0.15);
});

test("LV.16 through LV.19 report the LV.15 rate and say so", () => {
  for (const level of [16, 17, 18, 19]) {
    const r = discountForLevel(level, live);
    assert.equal("value" in r ? r.value : null, 0.15, `LV.${level} must not interpolate`);
    assert.match(("caveat" in r && r.caveat) || "", /isn't published/, `LV.${level} needs the caveat`);
  }
});

test("below the first published anchor it refuses instead of extrapolating", () => {
  for (const level of [1, 10, 14]) {
    const r = discountForLevel(level, live);
    assert.ok("refuse" in r, `LV.${level} returned a number where none is published`);
    assert.match(r.refuse, /isn't published/);
  }
});

test("no anchors, no answer", () => {
  const bare = factsWith({ "ore.per_hour": 10 });
  const r = discountForLevel(20, bare);
  assert.ok("refuse" in r);
});

// ─── priceMath: the docs' own worked example ───────────────────────────────

test("the published example: 1,000 Ore, LV.15, Field Requisition → 750", () => {
  const m = priceMath({ baseOre: 1000, level: 15, requisition: "field" }, live);
  assert.ok(m);
  assert.equal(m.reqDiscount, 100, "the requisition takes 10% of the base price first");
  assert.equal(m.base - m.reqDiscount, 900, "the docs show 900 before the level discount");
  assert.equal(m.levelDiscount, 150, "the level discount is 15% of the 1,000 base, not of 900");
  assert.equal(m.rawTotal, 750);
  assert.equal(m.total, 750, "the cap must not change a total the docs print");
  assert.equal(m.cap, 0.3);
  assert.equal(m.capSaving, 300);
  assert.equal(m.capBinding, false, "250 saved is under the 300 ceiling");
  assert.equal(m.saved, 250);
});

test("compounding the two discounts is the bug this catches", () => {
  // 10% then 15% of the subtotal is 765, not 750. If someone "simplifies" the order of operations
  // this is the assertion that fails.
  const m = priceMath({ baseOre: 1000, level: 15, requisition: "field" }, live);
  assert.notEqual(m?.total, 765);
  assert.equal(m?.total, 750);
});

test("LV.20 with both requisitions is capped at 40% of base", () => {
  // 20% level + 10% requisition = 30%, so the 40% ceiling does not bind. Stated as the arithmetic
  // it is, rather than as a magic total.
  const m = priceMath({ baseOre: 1000, level: 20, requisition: "general" }, live);
  assert.ok(m);
  assert.equal(m.total, 700);
  assert.equal(m.cap, 0.4);
  assert.equal(m.capBinding, false);
});

test("when the discounts would exceed the ceiling, the ceiling wins", () => {
  const generous = factsWith({ ...LIVE_FACTS, "discount.lv15": 0.35, "discount.lv20": 0.35, "req.percent": 0.15, "cap.with_general": 0.4 });
  const m = priceMath({ baseOre: 1000, level: 20, requisition: "general" }, generous);
  assert.ok(m);
  assert.equal(m.rawTotal, 500, "50% of discounts would have been applied");
  assert.equal(m.total, 600, "the total floors at base × (1 − cap)");
  assert.equal(m.capBinding, true);
  assert.equal(m.saved, 400);
});

test("a General Requisition caps at 40%, a Field-only one at 30%", () => {
  const field = priceMath({ baseOre: 1000, level: 20, requisition: "field" }, live);
  const general = priceMath({ baseOre: 1000, level: 20, requisition: "general" }, live);
  assert.equal(field?.cap, 0.3);
  assert.equal(general?.cap, 0.4);
});

test("an item under the requisition minimum leaves the ticket unused", () => {
  const m = priceMath({ baseOre: 350, level: 15, requisition: "field" }, live);
  assert.ok(m);
  assert.equal(m.reqTicketUnused, true, "the docs set the minimum base at 400 Ore");
  assert.equal(m.reqDiscount, 0);
  assert.equal(m.levelDiscount, 52.5, "the level discount still applies");
  assert.equal(m.total, 297.5);
});

test("two tracks take the better level, never the sum", () => {
  const one = priceMath({ baseOre: 1000, level: 12, requisition: "none" }, live);
  assert.equal(one, null, "LV.12 alone has no published rate, so the price is a refusal");
  const two = priceMath({ baseOre: 1000, level: 12, secondLevel: 20, requisition: "none" }, live);
  assert.ok(two);
  assert.equal(two.level, 20);
  assert.equal(two.discountRate, 0.2);
  assert.equal(two.total, 800, "the better of the two, not both added");
});

test("no requisition means no req discount and the field ceiling still guards", () => {
  const m = priceMath({ baseOre: 1000, level: 15, requisition: "none" }, live);
  assert.ok(m);
  assert.equal(m.reqDiscount, 0);
  assert.equal(m.total, 850);
});

test("a base price under the level discount floors at zero, never negative", () => {
  const harsh = factsWith({ ...LIVE_FACTS, "discount.lv15": 1.5 });
  const m = priceMath({ baseOre: 100, level: 15, requisition: "none" }, harsh);
  assert.ok(m);
  assert.ok(m.total >= 0, `total went negative: ${m.total}`);
});

// ─── Apple ──────────────────────────────────────────────────────────────────

test("the Apple factor scales a caller-supplied base price and says so", () => {
  const res = priceFrom({ baseOre: 1000, level: 15, requisition: "field", apple: true, item: "MacBook Air" }, live);
  const text = res.lines.join("\n");
  assert.equal(res.status, "ok");
  assert.match(text, /1,250/, "1,000 × 1.25");
  assert.match(text, /1.25 times/);
  assert.match(text, /base price \*you\* supplied/i);
});

test("Apple pricing never converts a dollar figure, because that rate is unpublished", () => {
  // SPEC §0.5: the USD→Ore conversion and the Apple formula are non-citable. The only way the
  // calculator can produce an Apple price is by scaling an Ore base, so no output may carry a
  // currency symbol or a dollar-derived total.
  const res = priceFrom({ baseOre: 1000, level: 20, requisition: "general", apple: true, item: "Mac mini" }, live);
  const text = res.lines.join("\n");
  // Naming USD is fine — the line says the conversion is *not* published. Producing a dollar figure
  // or the unpublished rate is not.
  assert.doesNotMatch(text, /\$\s?\d/, "a dollar amount appeared in an Ore answer");
  assert.doesNotMatch(text, /0\.435/, "the unpublished exchange rate leaked");
  assert.equal(res.lines.join("\n").match(/\b\d{1,2}\.\d{2,}\b/g)?.filter((x) => x !== "1.25").length ?? 0, 0, "an unexpected precise factor appeared");
});

test("with the factor unreadable, an Apple price refuses rather than assuming 1.25", () => {
  const noFactor = factsWith({ ...LIVE_FACTS, "apple.multiplier": null });
  const res = priceFrom({ baseOre: 1000, level: 20, requisition: "none", apple: true }, noFactor);
  assert.equal(res.status, "unavailable");
  assert.match(res.lines.join("\n"), /won't apply one from memory/);
});

// ─── /hannes-ore, /hannes-xp, /hannes-level ─────────────────────────────────

test("ore is hours × the published rate, with the era bonus shown separately", async () => {
  _setFactsForTests(live);
  const res = await calcOre("100");
  const text = res.lines.join("\n");
  assert.equal(res.status, "ok");
  assert.match(text, /100 approved hours → 1,000 Ore/);
  assert.match(text, /10 Ore\/h/);
  assert.match(text, /Era bonus.*100 Ore \(10%\)/);
  assert.match(text, /total      1,100 Ore/);
  assert.match(text, /Track XP   1,000 XP/);
  assert.match(text, /No multiplier, no peer score/);
  assert.ok(res.citations.includes("/docs/progress#work"));
});

test("ore refuses to guess when the rate is missing", async () => {
  _setFactsForTests(factsWith({ ...LIVE_FACTS, "ore.per_hour": null }));
  const res = await calcOre("100");
  assert.equal(res.status, "unavailable");
  assert.match(res.lines.join("\n"), /won't use a number from memory/);
  assert.ok(res.unavailable.some((u) => u.key === "ore.per_hour"));
});

test("0 hours is 0 Ore, not an error", async () => {
  _setFactsForTests(live);
  const res = await calcOre("0");
  assert.equal(res.status, "ok");
  assert.match(res.lines.join("\n"), /0 approved hours is 0 Ore/);
});

test("garbage hours gives usage, not a number", async () => {
  _setFactsForTests(live);
  const res = await calcOre("twelve");
  assert.equal(res.status, "invalid");
  assert.match(res.lines.join("\n"), /Usage: \/hannes-ore 120/);
});

test("xp is per-track and names the track back", async () => {
  _setFactsForTests(live);
  const res = await calcXp("40 tools");
  assert.equal(res.status, "ok");
  assert.match(res.lines.join("\n"), /400/);
  assert.match(res.lines.join("\n"), /tools/);
});

test("xp refuses an unknown track instead of guessing one", async () => {
  _setFactsForTests(live);
  const res = await calcXp("40 research");
  assert.equal(res.status, "invalid");
  assert.ok(res.citations.includes("/docs/tracks#one-project-one-track"));
});

test("level reads the published anchors and refuses between them", async () => {
  _setFactsForTests(live);
  const at178 = await calcLevel("178");
  assert.equal(at178.status, "ok");
  assert.match(at178.lines.join("\n"), /LV\.15/);

  const mid = await calcLevel("200");
  assert.equal(mid.status, "ok");
  const text = mid.lines.join("\n");
  // Between the published anchors the honest answer names the anchors it does have. The full
  // LV.1–LV.20 hour curve is unpublished (SPEC §0.5), so no intermediate hour figure may appear.
  assert.match(text, /178/);
  assert.match(text, /236/);
  assert.doesNotMatch(text, /LV\.\d+ is about \d+ hours/, "an unpublished level's hour target was invented");
  assert.doesNotMatch(text, /\b19[0-9] hours\b/, "an invented hour figure");
});

test("level refuses input that is not a number of hours", async () => {
  _setFactsForTests(live);
  const res = await calcLevel("LV.15");
  assert.equal(res.status, "invalid");
});

// ─── /hannes-price argument parsing ─────────────────────────────────────────

test("price args: item, level, connector, requisition kind, apple", () => {
  const a = parsePriceArgs("1000 15");
  assert.ok(!("error" in a));
  assert.equal(a.input.baseOre, 1000);
  assert.equal(a.input.level, 15);
  assert.equal(a.input.requisition, "none");
  assert.equal(a.input.secondLevel, undefined);
  assert.ok(!a.input.apple);

  const b = parsePriceArgs("Keyboard 20 or 15 general apple");
  assert.ok(!("error" in b));
  assert.equal(b.input.level, 20);
  assert.equal(b.input.secondLevel, 15);
  assert.equal(b.input.requisition, "general");
  assert.equal(b.input.apple, true);
});

test("price args: a name ending in a number is not a level", () => {
  // `MacBook Air 13 20` — the trailing 13 belongs to the product name, so the connector is what
  // separates a second level. Without this the parser reads 13 as the level.
  const r = parsePriceArgs("MacBook Air 13 20");
  assert.ok(!("error" in r));
  assert.equal(r.input.level, 20);
  assert.match(r.input.item ?? "", /MacBook Air 13/);
});

test("price args: empty input is a usage error", () => {
  const r = parsePriceArgs("");
  assert.ok("error" in r);
  assert.match(r.hint ?? "", /Usage: \/hannes-price/);
});

test("price above the published top level is refused as a typo", async () => {
  _setFactsForTests(live);
  const res = await calcPrice("1000 64");
  assert.equal(res.status, "invalid");
  assert.match(res.lines.join("\n"), /above the top level/);
});

test("price renders the documented example end to end", async () => {
  _setFactsForTests(live);
  const res = await calcPrice("1000 15 field");
  const text = res.lines.join("\n");
  assert.equal(res.status, "ok");
  assert.match(text, /base   1,000 Ore/);
  assert.match(text, /requisition  −100 Ore \(10% of base\)/);
  assert.match(text, /900 before the level discount/);
  assert.match(text, /level discount −150 Ore \(15% of base\)/);
  assert.match(text, /total  750 Ore/);
  assert.match(text, /cap    30% of base = 300 Ore saved — you saved 250, so it does not bind/);
  assert.match(text, /Nothing can be ordered yet/);
});

test("price under the requisition minimum keeps the ticket", async () => {
  _setFactsForTests(live);
  const res = await calcPrice("350 15 field");
  assert.match(res.lines.join("\n"), /ticket stays unused/);
});

test("nothing in a price answer is left uncited", async () => {
  _setFactsForTests(live);
  const res = await calcPrice("1000 20 general");
  assert.ok(res.citations.length >= 3, "a calculator answer must point at the pages it used");
  assert.ok(res.lines.join("\n").includes("Sources:"));
});
