import { expect, test } from "bun:test";
import { createFakeDocs, createFakeFilter } from "../../contracts/fakes";
import { createFakeModelGate } from "../../contracts/fakes";
import { createAdvisorModule } from "./index";

test("registers the private /loadout-advise command and adds it to the shared catalog", () => {
  const registered: string[] = [];
  const app = { command: (name: string) => { registered.push(name); } } as never;
  const catalog = { list: () => [], add: (command: { name: string }) => registered.push(`catalog:${command.name}`) } as never;
  const module = createAdvisorModule({
    ai: createFakeModelGate({ enabled: false }), docs: createFakeDocs(),
    filter: createFakeFilter(), siteBaseUrl: "https://site.test", catalog,
  });
  module.register(app, {} as never);
  expect(registered).toContain("/loadout-advise");
  expect(registered).toContain("catalog:/loadout-advise");
});

test("the model call uses the advise lane and the default model", async () => {
  let handler: ((args: Record<string, unknown>) => Promise<void>) | undefined;
  const app = { command: (_name: string, fn: typeof handler) => { handler = fn; } } as never;
  const catalog = { list: () => [], add: () => undefined } as never;
  const ai = createFakeModelGate({ reply: "A command line tool matches the Tools examples." });
  const docs = createFakeDocs({ "/docs/tracks": { title: "Tracks", sections: [], tables: [{ header: ["Track", "You might build", "What helps us understand it"], rows: [
    ["Tools", "CLIs, editors and libraries", "README and usage"],
    ["Systems", "Servers, databases and kernels", "Architecture and failure handling"],
    ["Compute", "Renderers, solvers and ML pipelines", "Reproducible benchmarks"],
    ["Hardware", "Boards, enclosures and firmware", "Design files and bill of materials"],
  ] }] } });
  createAdvisorModule({
    ai, docs, filter: createFakeFilter(), siteBaseUrl: "https://site.test", catalog,
  }).register(app, { stats: { commandsRun: 0 }, log: { warn() {} }, ai, config: { siteBaseUrl: "https://site.test", trackAdvisorEnabled: true } } as never);
  await handler?.({ ack: async () => undefined, command: { text: "I am building a CLI that parses CI logs", user_id: "U1", channel_id: "C1" }, respond: async () => undefined });
  expect(ai.calls.map((call) => [call.lane, call.model])).toEqual([["advise", undefined]]);
});
