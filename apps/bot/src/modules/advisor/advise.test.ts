import { expect, test } from "bun:test";
import { createFakeDocs, createFakeFilter, createFakeSafeguard, createFakeScreen } from "../../contracts/fakes";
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

test("screens first, checks the advise gate, retrieves grounding, then generates", async () => {
  const events: string[] = [];
  const screen = (text: string) => { events.push("screen"); return createFakeScreen()(text); };
  const ai: ModelGate = {
    enabled: () => { events.push("gate"); return true; },
    tokensUsedToday: () => 0,
    async call(request) { events.push("generation"); expect(request.lane).toBe("advise"); return { ok: true, text: "A CLI is a Tools project.", tokens: 5 }; },
  };
  await adviseIdea({ idea: "I am building a CLI that parses CI logs", userId: "U123", channelId: "C123" }, {
    ai, docs: docsWithTracks(events), screen, safeguard: createFakeSafeguard(), filter: createFakeFilter(), siteBaseUrl: "https://site.test",
  });
  expect(events).toEqual(["screen", "gate", "retrieval", "generation"]);
});

test("a safeguarding hit is handled privately and never reaches the model", async () => {
  const screen = createFakeScreen({ "kill myself": "self_harm" });
  const safeguard = createFakeSafeguard();
  const ai: ModelGate = { enabled: () => { throw new Error("gate reached"); }, tokensUsedToday: () => 0, call: async () => { throw new Error("model reached"); } };
  const result = await adviseIdea({ idea: "I might kill myself", userId: "U123", channelId: "C123" }, {
    ai, docs: docsWithTracks(), screen, safeguard, filter: createFakeFilter(), siteBaseUrl: "https://site.test",
  });
  expect(result).toEqual({ safeguarded: true });
  expect(screen.calls).toBe(1);
  expect(safeguard.events[0]?.kind).toBe("self_harm");
});

test("answers from deterministic rules when the model gate is unavailable", async () => {
  const ai: ModelGate = { enabled: () => false, tokensUsedToday: () => 0, call: async () => { throw new Error("disabled gate called"); } };
  const result = await adviseIdea({ idea: "I am building a CLI that parses CI logs", userId: "U123", channelId: "C123" }, {
    ai, docs: docsWithTracks(), screen: createFakeScreen(), safeguard: createFakeSafeguard(), filter: createFakeFilter(), siteBaseUrl: "https://site.test",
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
    ai, docs: docsWithTracks(), screen: createFakeScreen(), safeguard: createFakeSafeguard(), filter, siteBaseUrl: "https://site.test",
  });
  expect(result?.text).toContain("Guidance only");
  expect(result?.text).not.toContain("will be accepted");
  expect(filter.calls).toBe(2);
});

test("drops generated numbers that are absent from the retrieved track descriptions", async () => {
  const ai: ModelGate = { enabled: () => true, tokensUsedToday: () => 0, call: async () => ({ ok: true, text: "This CLI has 987 steps.", tokens: 5 }) };
  const result = await adviseIdea({ idea: "I am building a CLI that parses CI logs", userId: "U123", channelId: "C123" }, {
    ai, docs: docsWithTracks(), screen: createFakeScreen(), safeguard: createFakeSafeguard(), filter: createFakeFilter(), siteBaseUrl: "https://site.test",
  });
  expect(result?.text).not.toContain("987");
  expect(result?.text).toContain("Guidance only");
});
