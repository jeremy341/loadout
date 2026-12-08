import { describe, expect, test } from "bun:test";
import { createFakeDocs, createFakeFilter, createFakeModelGate } from "../../contracts/fakes";
import type { Logger, QaRow, SiteClient } from "../../types";
import { createDocsAnswerer } from "./answer";

const silent: Logger = { debug() {}, info() {}, warn() {}, error() {} };
const asker = { lane: "ask" as const, userId: "U0000000004", channelId: "C0000000003" };
const now = Date.parse("2026-12-01T00:00:00Z");

const PAGES: Parameters<typeof createFakeDocs>[0] = {
  "/docs/progress": { title: "Progress", sections: [
    { anchor: "levels", heading: "Levels", text: "A builder reaches level 15 after 178 approved hours. Ore is earned from approved hours." },
    { anchor: "era-length", heading: "Era length", text: "Each Era lasts two weeks." },
  ] },
  "/docs/eras": { title: "Eras", sections: [{ anchor: "length", heading: "How long is an Era", text: "An Era lasts two weeks and changes the theme." }] },
  "/docs/faq": { title: "FAQ", sections: [{ anchor: "eras", heading: "Era questions", text: "An Era lasts two weeks, then a new theme begins." }] },
  "/docs/eligibility": { title: "Eligibility", sections: [
    { anchor: "", heading: "", text: "LOADOUT is for high-school students aged 13 to 18. You do not need a club." },
    { anchor: "where-things-stand", heading: "Where do things stand right now", text: "LOADOUT hasn't opened. Acceptance and a start date aren't confirmed." },
  ] },
};

function site(initial: QaRow[] = []) {
  const rows = new Map(initial.map((row) => [row.question, row]));
  const lookups: string[] = [];
  const puts: string[] = [];
  const client = {
    qaGet: async (q: string) => { lookups.push(q); return rows.get(q) ?? null; },
    qaPut: async (row: { question: string; answer: string; links: string[] }) => { puts.push(row.question); rows.set(row.question, { ...row, hits: 0, confirmedAt: new Date(now).toISOString() }); },
  } as Pick<SiteClient, "qaGet" | "qaPut">;
  return { client, rows, lookups, puts };
}

function build(overrides: Partial<Parameters<typeof createDocsAnswerer>[0]> = {}, store = site()) {
  const answer = createDocsAnswerer({ siteBaseUrl: "https://site.test", site: store.client, fetch, now: () => now, log: silent, docs: createFakeDocs(PAGES), ...overrides });
  return { answer, ...store };
}

describe("the QA cache never sees personal data", () => {
  test("a question with personal details is answered but neither looked up nor stored", async () => {
    const { answer, lookups, puts } = build({ ai: createFakeModelGate({ reply: "A builder reaches level 15 after 178 approved hours." }) });
    const response = await answer("I'm Jake from Ohio, what level after approved hours? Write to jake@example.com", asker);
    expect(response && "text" in response ? response.text : "").toContain("level 15");
    expect(lookups).toEqual([]);
    expect(puts).toEqual([]);
  });

  test("an ordinary Docs question is looked up and stored under its own normalised words", async () => {
    const { answer, lookups, puts } = build({ ai: createFakeModelGate({ reply: "A builder reaches level 15 after 178 approved hours." }) });
    await answer("What level after approved hours?", asker);
    expect(lookups).toEqual(["what level after approved hours"]);
    expect(puts).toEqual(["what level after approved hours"]);
  });

  test("a question too long to cache is answered without touching the cache", async () => {
    const { answer, lookups, puts } = build({ ai: createFakeModelGate({ reply: "A builder reaches level 15 after 178 approved hours." }) });
    const response = await answer(`what level after approved hours ${"padding ".repeat(80)}`, asker);
    expect(response && "text" in response ? response.text : "").toContain("level 15");
    expect(lookups).toHaveLength(0);
    expect(puts).toHaveLength(0);
  });

  test("a cached answer for a different number is not reused", async () => {
    const stale: QaRow = { question: "how many hours do i need to reach level 4 in the systems track if i have shipped two projects", answer: "A builder reaches level 15 after 178 approved hours.", links: ["/docs/progress#levels"], hits: 1, confirmedAt: new Date(now).toISOString() };
    const store = site();
    store.client.qaGet = async () => stale;
    const ai = createFakeModelGate({ reply: "A builder reaches level 15 after 178 approved hours. Ore is earned from approved hours." });
    const { answer } = build({ ai }, store);
    await answer("How many hours do I need to reach level 3 in the systems track if I have shipped two projects?", asker);
    expect(ai.calls).toHaveLength(1);
  });
});

describe("without a model the first section is quoted only when it covers the question", () => {
  test("an off-topic question that shares one word is 'not in the docs'", async () => {
    const { answer } = build();
    expect(await answer("what is the weather for level")).toBeNull();
  });

  test("a covered question is answered with whole sentences and a link", async () => {
    const { answer } = build();
    const response = await answer("how many approved hours for level 15?");
    expect(response && "text" in response ? response.text : "").toBe("A builder reaches level 15 after 178 approved hours. Ore is earned from approved hours.");
    expect(response && "links" in response ? response.links[0] : "").toBe("/docs/progress#levels");
  });

  test("a long section is cut after a full sentence, never mid-sentence", async () => {
    const long = `${"Approved hours count toward your level in one track. ".repeat(20)}The last sentence says 178 hours.`;
    const { answer } = build({ docs: createFakeDocs({ "/docs/progress": { title: "Progress", sections: [{ anchor: "levels", heading: "Levels", text: long }] } }) });
    const response = await answer("how do approved hours count toward a level?");
    const text = response && "text" in response ? response.text : "";
    expect(text.length).toBeLessThanOrEqual(600);
    expect(text.endsWith(".")).toBe(true);
  });
});

describe("conflicts and pinned answers", () => {
  test("the conflict note names the pages and the pages arrive as citation links, not bare paths", async () => {
    const { answer } = build();
    const response = await answer("how long does an era last?");
    const text = response && "text" in response ? response.text : "";
    const links = response && "links" in response ? response.links : [];
    expect(text).toContain("The published pages differ about Era length");
    expect(text).not.toContain("/docs/");
    for (const path of ["/docs/eras", "/docs/faq", "/docs/progress"]) expect(links.some((link) => link.startsWith(path))).toBe(true);
  });

  test("a question with 'general' in it never gets the Era conflict note", async () => {
    const { answer } = build();
    const response = await answer("what is the general rule for approved hours?");
    expect(response && "text" in response ? response.text : "").not.toContain("Era");
  });

  test("a pinned answer is dropped when the reply filter refuses it", async () => {
    const refused = build({ filter: createFakeFilter(() => "unpublished_number") });
    const response = await refused.answer("when is the launch date?", { ...asker, userId: "U0000000PIN2" });
    expect(response && "text" in response ? response.text : "").not.toBe("LOADOUT hasn't opened.");
  });

  test("the launch status is quoted from the retrieved Docs text", async () => {
    const { answer } = build();
    const response = await answer("when is the launch date?");
    expect(response && "text" in response ? response.text : "").toBe("LOADOUT hasn't opened.");
  });
});
