import { expect, test } from "bun:test";
import { createFakeFacts } from "../../contracts/fakes";
import type { FactEntry } from "../../contracts/facts";
import { runCalc, TOO_LARGE } from "./calc";
import { PROVISIONAL_NOTE } from "./format";
import type { PrizeFact } from "./facts";
import type { CalcInput } from "./parse";
import { parseCalc } from "./parse";

const source = { title: "t", path: "/docs/progress", anchor: "" };
const entry = (value: number, provisional: boolean): FactEntry => ({ value, provisional, source });
const FACTS: Record<string, number> = { "ore.per_hour": 10, "xp.per_hour": 10, "era.bonus_percent": 10, "levels.hours.lv15": 178, "discount.lv15": 15, "discount.lv20": 20, "req.percent": 10, "req.min_ore": 400, "cap.field": 30, "cap.general": 40 };
const build = (provisional: boolean, omit: string[] = []) => createFakeFacts(Object.fromEntries(Object.entries(FACTS).filter(([key]) => !omit.includes(key)).map(([key, value]) => [key, entry(value, provisional)])));
const prizes: PrizeFact[] = [{ name: "Widget", baseOre: 50, provisional: false }, { name: "Widget case", baseOre: 5, provisional: false }, { name: "Laptop", baseOre: null, provisional: true }];
const parsed = (raw: string): CalcInput => {
  const input = parseCalc(raw);
  if (!input) throw new Error(`not a calculation: ${raw}`);
  return input;
};
const run = (raw: string, facts = build(true)) => runCalc(parsed(raw), facts, async () => prizes);

test("every calculator answer is labelled provisional while the facts are draft", async () => {
  for (const raw of ["ore 2", "ore 2 era", "xp 2 Systems", "level 15", "price 1000 15", "price 1000 15 field", "price 1000 15 general"]) {
    const text = await run(raw);
    expect(text).toContain("(provisional)");
    expect(text).toContain(PROVISIONAL_NOTE);
  }
});

test("a figure is not labelled provisional when none of its facts are, and it says the steps in plain words", async () => {
  expect(await run("ore 2", build(false))).toBe("*Base Ore:* 20 Ore\nYour approved hours times the published Ore rate.");
  expect(await run("price 1000 15 field", build(false))).not.toContain("provisional");
});

test("the price works with no requisition, a field requisition and a general requisition", async () => {
  expect(await run("price 1000 15")).toContain("850 Ore");
  expect(await run("price 1000 15 field")).toContain("750 Ore");
  expect(await run("price 1000 20 field")).toContain("700 Ore");
  expect(await run("price 1000 15 general")).toContain("750 Ore");
  expect(await run("price 300 15 field")).toContain("255 Ore");
});

test("the price stays unavailable when the published cap or a needed fact is missing", async () => {
  expect(await run("price 1000 15 field", build(true, ["cap.field"]))).toContain("not published yet");
  expect(await run("price 1000 15", build(true, ["cap.field"]))).toContain("not published yet");
  expect(await run("price 1000 15 general", build(true, ["cap.general"]))).toContain("not published yet");
  expect(await run("price 1000 15 field", build(true, ["req.percent"]))).toContain("not published yet");
  expect(await run("price 1000 15 field", build(true, ["req.min_ore"]))).toContain("not published yet");
  expect(await run("price 1000 17 field")).toContain("not published yet");
  expect(await run("ore 2 era", build(true, ["era.bonus_percent"]))).toContain("not published yet");
  expect(await run("level 16")).toContain("not published yet");
});

test("prize answers: exact, ambiguous, unpriced and unknown", async () => {
  expect(await run("prize widget")).toContain("*Widget:* 50 Ore");
  const ambiguous = await run("prize wid");
  expect(ambiguous).toContain("Widget; Widget case");
  expect(ambiguous).not.toMatch(/\d+ Ore/);
  const unpriced = await run("prize laptop");
  expect(unpriced).toContain("no single price is published yet");
  expect(unpriced).not.toMatch(/NaN|\d+ Ore/);
  expect(await run("prize zzz")).toContain("could not find a prize");
});

test("prize answers carry the provisional label from the row", async () => {
  const draft = await runCalc(parsed("prize widget"), build(true), async () => [{ name: "Widget", baseOre: 50, provisional: true }]);
  expect(draft).toContain("(provisional)");
});

test("a number too large for the calculator gets the too-large message", async () => {
  expect(await run("ore 99999999999")).toBe(TOO_LARGE);
  expect(TOO_LARGE).not.toContain("/loadout");
});
