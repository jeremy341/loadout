import { describe, expect, test } from "bun:test";
import { createFakeDocs, createFakeModelGate } from "../../contracts/fakes";
import type { Logger, QaRow, SiteClient } from "../../types";
import { createDocsAnswerer } from "./answer";

const silent: Logger = { debug() {}, info() {}, warn() {}, error() {} };
const asker = { lane: "ask" as const, userId: "U0000000004", channelId: "C0000000003" };
const now = Date.parse("2026-12-01T00:00:00Z");
const ANSWER = "A builder reaches level 15 after 178 approved hours. Ore is earned from approved hours.";

function docs() {
  return createFakeDocs({ "/docs/progress": { title: "Progress", sections: [{ anchor: "levels", heading: "Levels", text: ANSWER }] } });
}

function build(reply: string = ANSWER, initial: QaRow[] = []) {
  const rows = new Map<string, QaRow>(initial.map((row) => [row.question, row]));
  const lookups: string[] = [];
  const puts: { question: string; answer: string }[] = [];
  const site = {
    qaGet: async (q: string) => { lookups.push(q); return rows.get(q) ?? null; },
    qaPut: async (row: { question: string; answer: string; links: string[] }) => { puts.push(row); rows.set(row.question, { ...row, hits: 0, confirmedAt: new Date(now).toISOString() }); },
  } as Pick<SiteClient, "qaGet" | "qaPut">;
  const ai = createFakeModelGate({ reply });
  const answer = createDocsAnswerer({ siteBaseUrl: "https://site.test", site, fetch, now: () => now, log: silent, docs: docs(), ai });
  return { answer, ai, lookups, puts };
}

const PERSONAL = [
  "im jake smith from ohio how many approved hours for level 15",
  "my son jake is 14, how many ore does he get per approved hour",
  "hi its jake, how many approved hours for level 15",
  "jake here: how many approved hours for level 15",
  "How many approved hours for level 15? -Jake",
  "I am a 9th grader at lincoln high, how many approved hours for level 15",
  "my github is jakecodes, how many approved hours for level 15",
  "my name is Jake and i'm 14, how many ore per approved hour do i get",
];

describe("the QA cache holds only known words", () => {
  test.each(PERSONAL)("a question with personal words is answered but never looked up or stored: %s", async (question) => {
    const { answer, lookups, puts } = build();
    const response = await answer(question, asker);
    expect(response && "text" in response ? response.text : "").toContain("level 15");
    expect(lookups).toEqual([]);
    expect(puts).toEqual([]);
  });

  test("an ordinary question is stored, and the next person is served the stored answer without a model call", async () => {
    const { answer, ai, puts } = build();
    await answer("how many approved hours for level 15", asker);
    expect(puts.map((row) => row.question)).toEqual(["how many approved hours for level 15"]);
    await answer("How many approved hours for level 15?", asker);
    expect(ai.calls).toHaveLength(1);
  });

  test("an answer that greets someone is returned to the asker but never stored", async () => {
    const { answer, puts } = build(`Hi Jake, ${ANSWER}`);
    const response = await answer("how many approved hours for level 15", asker);
    expect(response && "text" in response ? response.text : "").toStartWith("Hi Jake");
    expect(puts).toEqual([]);
  });

  test("a stored answer that names someone is not served", async () => {
    const poisoned: QaRow = { question: "how many approved hours for level 15", answer: `Hi Jake, ${ANSWER}`, links: ["/docs/progress#levels"], hits: 3, confirmedAt: new Date(now).toISOString() };
    const { answer, ai } = build(ANSWER, [poisoned]);
    const response = await answer("how many approved hours for level 15", asker);
    expect(response && "text" in response ? response.text : "").not.toContain("Jake");
    expect(ai.calls).toHaveLength(1);
  });

});

describe("a very long message", () => {
  test("is screened in full but only a capped part is used afterwards, and it is handled quickly", async () => {
    const { answer, ai } = build();
    const started = performance.now();
    await answer(`how many approved hours ${"a".repeat(40_000)}`, asker);
    expect(performance.now() - started).toBeLessThan(500);
    const prompt = ai.calls[0]?.prompt ?? "";
    expect(prompt.length).toBeLessThan(2500);
  });
});
