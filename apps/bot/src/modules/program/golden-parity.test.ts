import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { createFakeDocsFromMarkdown } from "../../contracts/fakes";
import { calculateOre } from "./ore";
import { calculatePrice } from "./price";
import { calculateXp } from "./xp";
import { extractFacts } from "./facts";
import { formatNumber } from "./format";
import { levelTarget } from "./levels";

type Expected = {
  legacyCalculatorEntryCount: number;
  individualSamples: Record<string, string>;
  intentionalUnavailable: { key: string; reason: string }[];
};

const expected = JSON.parse(readFileSync(resolve(import.meta.dir, "fixtures/golden-parity.expected.json"), "utf8")) as Expected;

async function publicFacts() {
  const docsRoot = resolve(import.meta.dir, "../../../../../content/docs");
  const pages = Object.fromEntries(readdirSync(docsRoot)
    .filter((file) => file.endsWith(".md"))
    .map((file) => [`/docs/${file.slice(0, -3)}`, readFileSync(resolve(docsRoot, file), "utf8")]));
  return extractFacts(createFakeDocsFromMarkdown(pages));
}

// A golden sample that is missing from the fixture fails the test, instead of comparing against undefined.
function sample(key: string): string {
  const value = expected.individualSamples[key];
  if (value === undefined) throw new Error(`golden sample is missing: ${key}`);
  return value;
}

test("archived calculator fixture scope and exposed formatting examples remain stable", () => {
  expect(expected.legacyCalculatorEntryCount).toBe(631);
  expect(formatNumber(0)).toBe(sample("fmtHours 0"));
  expect(formatNumber(1.25)).toBe(sample("fmtHours 1.25"));
  expect(formatNumber(1234.5678)).toBe(sample("fmtHours 1234.5678"));
});

test("published Docs drive calculator outputs and the expected unavailable facts", async () => {
  const facts = await publicFacts();
  const value = (key: string) => {
    const entry = facts.get(key);
    return typeof entry?.value === "number" ? entry.value : null;
  };

  expect(value("ore.per_hour")).toBe(10);
  expect(value("xp.per_hour")).toBe(10);
  expect(value("levels.hours.lv15")).toBe(178);
  expect(value("levels.hours.lv18")).toBe(236);
  expect(value("levels.hours.lv20")).toBe(275);
  expect(value("discount.lv15")).toBe(15);
  expect(value("discount.lv20")).toBe(20);
  expect(value("req.percent")).toBe(10);
  expect(value("req.min_ore")).toBe(400);
  expect(value("cap.general")).toBe(40);
  expect(value("cap.field")).toBe(30);

  const missing = new Set(facts.missing());
  expect(expected.intentionalUnavailable.map(({ key }) => key).sort()).toEqual(["levels.max"]);
  expect([...missing].sort()).toEqual(["levels.max"]);
  expect(value("levels.max")).toBeNull();

  expect(calculateOre({ hours: 10, rate: value("ore.per_hour") })).toEqual({ value: 100, status: "available" });
  expect(calculateOre({ hours: 10, rate: value("ore.per_hour"), eraEligible: true, eraBonusPercent: value("era.bonus_percent") })).toEqual({ value: 110, status: "available" });
  expect(calculateXp({ hours: 10, rate: value("xp.per_hour") })).toEqual({ value: 100, status: "available" });
  expect(levelTarget({ level: 18, milestones: { 15: value("levels.hours.lv15") ?? undefined, 18: value("levels.hours.lv18") ?? undefined, 20: value("levels.hours.lv20") ?? undefined } })).toBe(236);
  expect(levelTarget({ level: 19, milestones: {} })).toBeNull();
  expect(calculatePrice({ baseOre: 1000, discountPercent: 15, requisitionPercent: value("req.percent"), capPercent: value("cap.general"), minimumOre: value("req.min_ore") })).toBe(750);
  expect(calculatePrice({ baseOre: 1000, discountPercent: 15, requisitionPercent: value("req.percent"), capPercent: value("cap.field"), minimumOre: value("req.min_ore") })).toBe(750);
  // At LV.20 the field cap binds: 20% + 10% = 30% of the base price, the published field maximum.
  expect(calculatePrice({ baseOre: 1000, discountPercent: 20, requisitionPercent: value("req.percent"), capPercent: value("cap.field"), minimumOre: value("req.min_ore") })).toBe(700);
  // The Docs are drafts, so every extracted figure is provisional.
  for (const key of ["ore.per_hour", "xp.per_hour", "levels.hours.lv15", "cap.field", "cap.general", "discount.lv15"]) expect(facts.get(key)?.provisional).toBe(true);
});
