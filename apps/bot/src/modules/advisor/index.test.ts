import { expect, test } from "bun:test";
import { createFakeDocs, createFakeFilter, createFakeSafeguard, createFakeScreen } from "../../contracts/fakes";
import { createFakeModelGate } from "../../contracts/fakes";
import { createAdvisorModule } from "./index";

test("registers the private /loadout-advise command and adds it to the shared catalog", () => {
  const registered: string[] = [];
  const app = { command: (name: string) => { registered.push(name); } } as never;
  const catalog = { list: () => [], add: (command: { name: string }) => registered.push(`catalog:${command.name}`) } as never;
  const module = createAdvisorModule({
    ai: createFakeModelGate({ enabled: false }), docs: createFakeDocs(), screen: createFakeScreen(), safeguard: createFakeSafeguard(),
    filter: createFakeFilter(), siteBaseUrl: "https://site.test", catalog,
  });
  module.register(app, {} as never);
  expect(registered).toContain("/loadout-advise");
  expect(registered).toContain("catalog:/loadout-advise");
});

test("a safeguarded idea gets the private safeguarding reply through respond and nothing else", async () => {
  let handler: ((args: Record<string, unknown>) => Promise<void>) | undefined;
  const app = { command: (_name: string, fn: typeof handler) => { handler = fn; } } as never;
  const catalog = { list: () => [], add: () => undefined } as never;
  const safeguard = { async handle(event: { reply?: (text: never) => Promise<unknown> }) { await event.reply?.("private line" as never); } };
  createAdvisorModule({
    ai: createFakeModelGate({ enabled: false }), docs: createFakeDocs(), screen: createFakeScreen({ "kill myself": "self_harm" }), safeguard: safeguard as never,
    filter: createFakeFilter(), siteBaseUrl: "https://site.test", catalog,
  }).register(app, { stats: { commandsRun: 0 }, log: { warn() {} }, ai: createFakeModelGate({ enabled: false }), config: { siteBaseUrl: "https://site.test", trackAdvisorEnabled: true } } as never);
  const sent: unknown[] = [];
  await handler?.({ ack: async () => undefined, command: { text: "I want to kill myself", user_id: "U1", channel_id: "C1" }, respond: async (message: unknown) => { sent.push(message); } });
  expect(sent).toEqual([{ text: "private line", response_type: "ephemeral" }]);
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
    ai, docs, screen: createFakeScreen(), safeguard: createFakeSafeguard(), filter: createFakeFilter(), siteBaseUrl: "https://site.test", catalog,
  }).register(app, { stats: { commandsRun: 0 }, log: { warn() {} }, ai, config: { siteBaseUrl: "https://site.test", trackAdvisorEnabled: true } } as never);
  await handler?.({ ack: async () => undefined, command: { text: "I am building a CLI that parses CI logs", user_id: "U1", channel_id: "C1" }, respond: async () => undefined });
  expect(ai.calls.map((call) => [call.lane, call.model])).toEqual([["advise", undefined]]);
});
