import { expect, test } from "bun:test";
import { createFakeDocsFromMarkdown } from "../../contracts/fakes";
import { createFactsProvider, extractFacts, isDraftPage } from "./facts";

const docs = createFakeDocsFromMarkdown({
  "/docs/progress": "# Progress\nEvery approved hour earns **10 Ore**. Each approved hour gives **10 Track XP**.\nLV.15 is a target of about **178 approved hours** in one track, LV.18 about **236 hours**, and LV.20 about **275 hours**.\nYour permanent discount grows, reaching **15% at LV.15** and **20% at LV.20**.",
  "/docs/pricing": "# Pricing\nTogether they can't go above **40%** of the base price with a General Requisition, or **30%** with only a Field Requisition.",
  "/docs/requisitions": "# Requisitions\nThey all give the same **extra 10% discount**. Base price must be **400 Ore**.",
  "/docs/prizes": "# Prizes\nThis is the working prize list. These prices are provisional.\n| Prize | Base price |\n| --- | --- |\n| Widget | 50 Ore |",
  "/docs/eras": "# Eras\n## Shared\nOne approved hour adds one point.\n## Bonus\nA marked project earns **10% extra Ore**.",
});

test("extracts anchored public quantities and labels working catalog prices provisional", async () => {
  const facts = await extractFacts(docs);
  expect(facts.get("ore.per_hour")?.value).toBe(10);
  expect(facts.get("levels.hours.lv20")?.value).toBe(275);
  expect(facts.get("prize.widget")?.provisional).toBe(true);
});

test("returns missing keys when docs no longer match their expected wording", async () => {
  const altered = createFakeDocsFromMarkdown({ "/docs/progress": "# Progress\nEvery hour may earn something." });
  const facts = await extractFacts(altered);
  expect(facts.get("ore.per_hour")).toBeUndefined();
  expect(facts.missing()).toContain("ore.per_hour");
});

test("refreshes the next snapshot when a public Docs version changes", async () => {
  const provider = createFactsProvider({ docs, ttlMs: 60_000, now: () => 1 });
  const first = await provider.current();
  docs.setPage("/docs/progress", { title: "Progress", sections: [{ anchor: "", heading: "", text: "Every approved hour earns 12 Ore." }] });
  const next = await provider.current();
  expect(next.version).not.toBe(first.version);
  expect(next.get("ore.per_hour")?.value).toBe(12);
});

test("facts are provisional while a page is a draft, and final only when its status says so", async () => {
  const draft = createFakeDocsFromMarkdown({ "/docs/progress": "---\nstatus: draft\n---\n# Progress\nEvery approved hour earns **10 Ore**." });
  expect((await extractFacts(draft)).get("ore.per_hour")?.provisional).toBe(true);
  const unknown = createFakeDocsFromMarkdown({ "/docs/progress": "# Progress\nEvery approved hour earns **10 Ore**." });
  expect((await extractFacts(unknown)).get("ore.per_hour")?.provisional).toBe(true);
  const final = createFakeDocsFromMarkdown({ "/docs/progress": "---\nstatus: published\n---\n# Progress\nEvery approved hour earns **10 Ore**." });
  expect((await extractFacts(final)).get("ore.per_hour")?.provisional).toBe(false);
  expect(isDraftPage(null)).toBe(true);
  expect(isDraftPage("status: Draft")).toBe(true);
});

test("the field cap is read from the wording the pricing page publishes", async () => {
  const facts = await extractFacts(docs);
  expect(facts.get("cap.field")?.value).toBe(30);
  expect(facts.get("cap.general")?.value).toBe(40);
});

test("a prize row with a range or empty price is not turned into a fact", async () => {
  const messy = createFakeDocsFromMarkdown({ "/docs/prizes": "# Prizes\n| Prize | Base price |\n| --- | --- |\n| Widget | 50 Ore |\n| Range | 1,200–1,500 Ore |\n| Blank | , Ore |" });
  const facts = await extractFacts(messy);
  expect(facts.get("prize.widget")?.value).toBe(50);
  expect(facts.get("prize.range")).toBeUndefined();
  expect(facts.get("prize.blank")).toBeUndefined();
  expect(facts.published().numbers.has(1500)).toBe(false);
});

test("concurrent current() calls share one extraction, and a later call starts a new check", async () => {
  const counting = createFakeDocsFromMarkdown({ "/docs/progress": "# Progress\nEvery approved hour earns **10 Ore**." });
  let extractions = 0;
  const original = counting.tables.bind(counting);
  counting.tables = async (path: string) => { if (path === "/docs/prizes") extractions += 1; return original(path); };
  const provider = createFactsProvider({ docs: counting, ttlMs: 60_000, now: () => 1 });
  const [a, b, c] = await Promise.all([provider.current(), provider.current(), provider.current()]);
  expect(a).toBe(b);
  expect(b).toBe(c);
  expect(extractions).toBe(1);
  expect(await provider.current()).toBe(a);
  expect(extractions).toBe(1);
});

test("a failed extraction is not cached for the callers that come after it", async () => {
  const flaky = createFakeDocsFromMarkdown({ "/docs/progress": "# Progress\nEvery approved hour earns **10 Ore**." });
  let fail = true;
  const original = flaky.version.bind(flaky);
  flaky.version = async () => { if (fail) throw new Error("down"); return original(); };
  const provider = createFactsProvider({ docs: flaky });
  await expect(Promise.all([provider.current(), provider.current()])).rejects.toThrow("down");
  fail = false;
  expect((await provider.current()).get("ore.per_hour")?.value).toBe(10);
});

test("the level maximum is read with or without the word lifetime", async () => {
  for (const sentence of ["Each track has **20 levels**.", "Each track has **20 lifetime levels**."]) {
    const facts = await extractFacts(createFakeDocsFromMarkdown({ "/docs/progress": `# Progress\n${sentence}` }));
    expect(facts.get("levels.max")?.value).toBe(20);
  }
});
