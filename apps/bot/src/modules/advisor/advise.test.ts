import { expect, test } from "bun:test";
import { createFakeDocs, createFakeFilter } from "../../contracts/fakes";
import type { ModelGate } from "../../contracts/model";
import { adviseIdea } from "./advise";

function docsWithTracks(events: string[] = []) {
  const docs = createFakeDocs({ "/docs/tracks": {
    title: "Tracks", sections: [], tables: [{ header: ["Track", "You might build", "What helps us understand it"], rows: [
      ["Tools", "CLIs, editors and libraries", "README and usage"],
      ["Systems", "Servers, databases and kernels", "Architecture and failure handling"],
      ["Compute", "Renderers, solvers and ML pipelines", "Reproducible benchmarks"],
      ["Hardware", "Boards, enclosures and firmware", "Design files and bill of materials"],
    ] }],
  } });
  const tables = docs.tables.bind(docs);
  docs.tables = async (path) => { events.push("retrieval"); return tables(path); };
  return docs;
}

test("answers from deterministic rules when the model gate is unavailable", async () => {
  const ai: ModelGate = { enabled: () => false, tokensUsedToday: () => 0, call: async () => { throw new Error("disabled gate called"); } };
  const result = await adviseIdea({ idea: "I am building a CLI that parses CI logs", userId: "U123", channelId: "C123" }, {
    ai, docs: docsWithTracks(), filter: createFakeFilter(), siteBaseUrl: "https://site.test",
  });
  expect(result?.text).toContain("Tools");
  expect(result?.text.toLowerCase()).toContain("guidance");
  expect(result?.text).toContain("not a review decision");
  expect(result?.text).toContain("promise of acceptance");
});

test("falls back to filtered rule advice when generated wording is rejected", async () => {
  const ai: ModelGate = { enabled: () => true, tokensUsedToday: () => 0, call: async () => ({ ok: true, text: "This project will be accepted.", tokens: 5 }) };
  const filter = createFakeFilter((text) => text.includes("will be accepted") ? "outcome_claim" : null);
  const result = await adviseIdea({ idea: "I am building a CLI that parses CI logs", userId: "U123", channelId: "C123" }, {
    ai, docs: docsWithTracks(), filter, siteBaseUrl: "https://site.test",
  });
  expect(result?.text).toContain("Guidance only");
  expect(result?.text).not.toContain("will be accepted");
  expect(filter.calls).toBe(2);
});

test("drops generated numbers that are absent from the retrieved track descriptions", async () => {
  const ai: ModelGate = { enabled: () => true, tokensUsedToday: () => 0, call: async () => ({ ok: true, text: "This CLI has 987 steps.", tokens: 5 }) };
  const result = await adviseIdea({ idea: "I am building a CLI that parses CI logs", userId: "U123", channelId: "C123" }, {
    ai, docs: docsWithTracks(), filter: createFakeFilter(), siteBaseUrl: "https://site.test",
  });
  expect(result?.text).not.toContain("987");
  expect(result?.text).toContain("Guidance only");
});
