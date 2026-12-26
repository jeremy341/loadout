import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { extractFacts } from "./facts";
import { createFakeDocsFromMarkdown } from "../../contracts/fakes";

test("public Docs continue to publish the phrases and values required by calculators", async () => {
  const root = resolve(import.meta.dir, "../../../../../content/docs");
  const files = Object.fromEntries(readdirSync(root).filter((file) => file.endsWith(".md")).map((file) => [`/docs/${file.slice(0, -3)}`, readFileSync(resolve(root, file), "utf8")]));
  const facts = await extractFacts(createFakeDocsFromMarkdown(files));
  const expectedValues = {
    "ore.per_hour": 10,
    "xp.per_hour": 10,
    "levels.max": 20,
    "levels.hours.lv15": 178,
    "levels.hours.lv18": 236,
    "levels.hours.lv20": 275,
    "discount.lv15": 15,
    "discount.lv20": 20,
    "req.levels": "5, 8, 11, 15, 18 and 20",
    "era.bonus_percent": 10,
    "era.points_per_hour": 1,
    "cap.field": 30,
    "cap.general": 40,
  };
  for (const [key, value] of Object.entries(expectedValues)) expect(facts.get(key)?.value).toBe(value);
  // The requisitions page states the same caps in its own words; they must agree with the pricing page.
  expect(files["/docs/requisitions"]).toMatch(/at most\s+\*{0,2}30%\*{0,2}\s+of the base price/i);
  expect(files["/docs/requisitions"]).toMatch(/the cap is\s+\*{0,2}40%/i);
  // The Docs are still drafts, so every calculator figure is provisional.
  expect(facts.get("ore.per_hour")?.provisional).toBe(true);
  expect(facts.get("cap.field")?.provisional).toBe(true);
});
