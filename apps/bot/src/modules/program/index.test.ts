import { expect, test } from "bun:test";
import { commandCatalog, createCatalog } from "../commands/catalog";
import { createFakeDocsFromMarkdown, createFakeFactsProvider } from "../../contracts/fakes";
import { fakeApp, fakeCtx, MEMBER_ID, CHANNEL } from "../_testkit";
import { createFakeFacts } from "../../contracts/fakes";
import { createProgramModule, CALC_REQUESTS_PER_WINDOW, RATE_LIMITED_TEXT } from "./index";
import { createFactsProvider } from "./facts";

test("registers the command, catalogs it, and replies privately through the safety filter", async () => {
  const docs = createFakeDocsFromMarkdown({ "/docs/progress": "# Progress\n## Work\nEvery approved hour earns **10 Ore**." });
  const facts = createFakeFacts({ "ore.per_hour": { value: 10, provisional: false, source: { title: "Progress", path: "/docs/progress", anchor: "work" } } });
  const catalog = createCatalog();
  const app = fakeApp();
  const ctx = fakeCtx({ config: { calculatorsEnabled: true } });
  createProgramModule({ docs, facts: createFakeFactsProvider(facts) }, catalog).register(app as never, ctx);
  const handler = app.commands.get("/loadout-calc");
  expect(catalog.list().map((entry) => entry.name)).toContain("/loadout-calc");
  expect(handler).toBeDefined();
  const replies: { text: string; response_type?: string }[] = [];
  await handler?.({ ack: async () => {}, command: { text: "ore 2", user_id: MEMBER_ID, channel_id: CHANNEL }, respond: async (message: { text: string; response_type?: string }) => { replies.push(message); } });
  expect(replies[0]?.text).toContain("20 Ore");
  expect(replies[0]?.response_type).toBe("ephemeral");
  expect(ctx.says).toHaveLength(0);
});

const PAGES: Record<string, string> = {
  "/docs/progress": "---\nstatus: draft\n---\n# Progress\n## Work\nEvery approved hour earns **10 Ore**. Each approved hour gives **10 Track XP**.\n## Levels\nLV.15 is a target of about **178 approved hours** in one track. Your permanent discount grows, reaching **15% at LV.15** and **20% at LV.20**.",
  "/docs/pricing": "---\nstatus: draft\n---\n# Pricing\nTogether they can't go above **40% of the base price** with a General Requisition, or **30%** with only a Field Requisition.",
  "/docs/requisitions": "---\nstatus: draft\n---\n# Requisitions\nThey give the same **extra 10% discount**. The item's base price must be **400 Ore** or more.",
  "/docs/prizes": "---\nstatus: draft\n---\n# Prizes\n| Prize | Base price |\n| --- | --- |\n| Widget | 50 Ore |\n| Widget case | 5 Ore |\n| Range | 1,200–1,500 Ore |",
};

async function setup(now?: Date) {
  const docs = createFakeDocsFromMarkdown(PAGES);
  const provider = createFactsProvider({ docs });
  const app = fakeApp();
  const ctx = fakeCtx({ ...(now ? { now } : {}), config: { calculatorsEnabled: true } });
  createProgramModule({ docs, facts: provider }, createCatalog()).register(app as never, ctx);
  const handler = app.commands.get("/loadout-calc");
  const call = async (text: string, user = MEMBER_ID): Promise<string> => {
    const replies: { text: string }[] = [];
    await handler?.({ ack: async () => {}, command: { text, user_id: user, channel_id: CHANNEL }, respond: async (message: { text: string }) => { replies.push(message); } });
    return replies[0]?.text ?? "";
  };
  return { call, docs };
}

test("price answers work for the field and no-requisition cases and say they are provisional, through the safety filter", async () => {
  const { call } = await setup();
  const field = await call("price 1000 15 field");
  expect(field).toContain("750 Ore");
  expect(field).toContain("(provisional)");
  expect(field).toContain("draft Docs");
  expect(await call("price 1000 15")).toContain("850 Ore");
  expect(await call("price 1000 20 req")).toContain("700 Ore");
  expect(await call("price 1000 15 general")).toContain("750 Ore");
});

test("every calculator kind is labelled provisional while the Docs are drafts", async () => {
  const { call } = await setup();
  for (const text of ["ore 3", "xp 3 Tools", "level 15", "prize widget"]) expect(await call(text)).toContain("provisional");
});

test("bad numbers, ambiguous prizes and a range price are refused without a figure", async () => {
  const { call } = await setup();
  expect(await call("ore 0x10")).toContain("Use:");
  expect(await call("ore 1e308 era")).toContain("Use:");
  expect(await call("ore 999999999")).toContain("too large");
  const ambiguous = await call("prize wid");
  expect(ambiguous).toContain("Widget");
  expect(ambiguous).toContain("Widget case");
  expect(ambiguous).not.toContain("50 Ore");
  const range = await call("prize range");
  expect(range).toContain("no single price");
  expect(range).not.toMatch(/1,?500|NaN/);
});

test("the calculator is rate limited per user", async () => {
  const { call } = await setup();
  for (let i = 0; i < CALC_REQUESTS_PER_WINDOW; i += 1) expect(await call("ore 1")).toContain("10 Ore");
  expect(await call("ore 1")).toBe(RATE_LIMITED_TEXT);
  expect(await call("ore 1", "U_OTHER")).toContain("10 Ore");
});

test("usage and too-large replies are fixed text and never go through the factual filter", async () => {
  const { call } = await setup();
  for (const text of ["", "   ", "bogus", "ore", "ore -1", "ore 0x10"]) {
    const reply = await call(text);
    expect(reply).toContain("/loadout-calc");
    expect(reply).not.toContain("cannot safely");
  }
  expect(await call("level 100000")).toContain("too large");
});

test("no reply ever contains Infinity or NaN", async () => {
  const { call } = await setup();
  for (const text of ["ore 1e308 era", "ore Infinity", "ore NaN", "price 1e308 15", "xp 1e999", "level 1e5", "prize NaN"]) expect(await call(text)).not.toMatch(/Infinity|NaN|∞/);
});
