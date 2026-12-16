import { expect, test } from "bun:test";
import { createFakeDocs, createFakeFilter } from "../../contracts/fakes";
import { createFakeModelGate } from "../../contracts/fakes";
import { createAdvisorModule } from "./index";

test("registers the private /loadout-advise command and adds it to the shared catalog", () => {
  const registered: string[] = [];
  const app = { command: (name: string) => { registered.push(name); } } as never;
  const catalog = { list: () => [], add: (command: { name: string }) => registered.push(`catalog:${command.name}`) } as never;
  const module = createAdvisorModule({
    docs: createFakeDocs(),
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
    docs, filter: createFakeFilter(), siteBaseUrl: "https://site.test", catalog,
  }).register(app, { stats: { commandsRun: 0 }, log: { warn() {} }, ai, now: () => new Date(), config: { siteBaseUrl: "https://site.test", trackAdvisorEnabled: true } } as never);
  await handler?.({ ack: async () => undefined, command: { text: "I am building a CLI that parses CI logs", user_id: "U1", channel_id: "C1" }, respond: async () => undefined });
  expect(ai.calls.map((call) => [call.lane, call.model])).toEqual([["advise", undefined]]);
});

test("the eleventh /loadout-advise in a minute is refused before any model call", async () => {
  let handler: ((args: Record<string, unknown>) => Promise<void>) | undefined;
  const app = { command: (_name: string, fn: typeof handler) => { handler = fn; } } as never;
  const catalog = { list: () => [], add: () => undefined } as never;
  const ai = createFakeModelGate({ reply: "Tools." });
  createAdvisorModule({ docs: createFakeDocs(), filter: createFakeFilter(), siteBaseUrl: "https://site.test", catalog })
    .register(app, { stats: { commandsRun: 0 }, log: { warn() {} }, ai, now: () => new Date(), config: { siteBaseUrl: "https://site.test", trackAdvisorEnabled: true } } as never);
  const sent: string[] = [];
  const ask = () => handler?.({ ack: async () => undefined, command: { text: "a CLI", user_id: "U1", channel_id: "C1" }, respond: async (m: { text: string }) => { sent.push(m.text); } });
  for (let i = 0; i < 10; i += 1) await ask();
  const callsBefore = ai.calls.length;
  sent.length = 0;
  await ask();
  expect(sent).toEqual(["Too many commands in a minute. Wait a moment and try again."]);
  expect(ai.calls.length).toBe(callsBefore);
});
