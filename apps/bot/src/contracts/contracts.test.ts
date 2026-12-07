import { describe, expect, test } from "bun:test";
import { citationPath } from "./docs";
import { createFakeDocs, createFakeDocsFromMarkdown, createFakeFacts, createFakeFactsProvider, createFakeFilter, createFakeModelGate, createFakeSafeguard, createFakeScreen, createForbiddenModelGate, fakeFilterContext, passThroughFilter } from "./fakes";
import { NO_PUBLISHED_FACTS } from "./facts";
import { isOwnMessage, resolveBotIdentity, type BotIdentity } from "./identity";
import { FILTER_REASONS, SCREEN_KINDS } from "./safety";

const PAGES = {
  "/docs/progress": {
    title: "Progress",
    sections: [
      { anchor: "", heading: "Progress", text: "Levels come from approved hours." },
      { anchor: "work", heading: "Work", text: "Ore is earned for approved hours." },
    ],
  },
  "/docs/faq": { title: "FAQ", sections: [{ anchor: "age", heading: "Age", text: "Builders are 13 to 18." }] },
};

describe("fake docs source", () => {
  test("searches sections by shared words, best first, within the limit", async () => {
    const docs = createFakeDocs(PAGES);
    const hits = await docs.search("how is Ore earned for hours", 5);
    expect(hits.map((h) => h.section.anchor)).toEqual(["work", ""]);
    expect(hits[0]?.section.path).toBe("/docs/progress");
    expect(await docs.search("how is Ore earned for hours", 1)).toHaveLength(1);
    expect(await docs.search("zzz", 5)).toEqual([]);
  });

  test("returns sections, page text, page list and null for a missing page", async () => {
    const docs = createFakeDocs(PAGES);
    expect((await docs.section("/docs/faq", "age"))?.heading).toBe("Age");
    expect(await docs.section("/docs/faq", "nope")).toBeNull();
    expect(await docs.pageText("/docs/nope")).toBeNull();
    expect(await docs.pageText("/docs/faq")).toContain("13 to 18");
    expect((await docs.pages()).map((p) => p.path)).toEqual(["/docs/progress", "/docs/faq"]);
  });

  test("an edit changes the version, and a failure can be injected", async () => {
    const docs = createFakeDocs(PAGES);
    const before = await docs.version();
    docs.setPage("/docs/faq", { title: "FAQ", sections: [] });
    expect(await docs.version()).not.toBe(before);
    docs.removePage("/docs/faq");
    expect(await docs.pageText("/docs/faq")).toBeNull();
    docs.failWith = new Error("down");
    await expect(docs.search("x", 1)).rejects.toThrow("down");
    expect(docs.calls.at(-1)).toBe("search");
  });

  test("citationPath gives a site path, with the anchor when there is one", () => {
    expect(citationPath({ path: "/docs/progress", anchor: "work" })).toBe("/docs/progress#work");
    expect(citationPath({ path: "/docs/progress", anchor: "" })).toBe("/docs/progress");
  });
});

describe("fake docs from Markdown", () => {
  const md = [
    "# Prizes",
    "Intro line.",
    "",
    "## Base price",
    "The **Base price** list:",
    "",
    "| Item | Base price |",
    "| --- | ---: |",
    "| ESP32 kit | 455 Ore |",
    "| Pi Zero | 120 Ore |",
    "",
    "### Levels & caps",
    "LV.15 needs **275** hours.",
  ].join("\n");

  test("splits headings into sections with slug anchors and keeps the Markdown text", async () => {
    const docs = createFakeDocsFromMarkdown({ "/docs/prizes": md });
    expect((await docs.pages())[0]).toEqual({ path: "/docs/prizes", title: "Prizes" });
    expect((await docs.section("/docs/prizes", "levels-caps"))?.text).toBe("LV.15 needs **275** hours.");
    expect((await docs.section("/docs/prizes", "base-price"))?.text).toContain("**Base price**");
    expect((await docs.section("/docs/prizes", "prizes"))?.text).toBe("Intro line.");
  });

  test("keeps table structure, and a page with no table has none", async () => {
    const docs = createFakeDocsFromMarkdown({ "/docs/prizes": md, "/docs/faq": "# FAQ\nNo table." });
    expect(await docs.tables("/docs/prizes")).toEqual([{ header: ["Item", "Base price"], rows: [["ESP32 kit", "455 Ore"], ["Pi Zero", "120 Ore"]] }]);
    expect(await docs.tables("/docs/faq")).toEqual([]);
    expect(await docs.tables("/docs/missing")).toEqual([]);
  });
});

describe("fake facts", () => {
  const source = { title: "Progress", path: "/docs/progress", anchor: "levels" };

  test("publishes the numbers of its entries plus the discounts", () => {
    const facts = createFakeFacts({ lv15: { value: 275, provisional: true, source }, label: { value: "text", provisional: false, source } }, { discounts: [15, 20], missing: ["prize"] });
    expect(facts.get("lv15")?.value).toBe(275);
    expect(facts.get("nope")).toBeUndefined();
    expect([...facts.published().numbers].sort((a, b) => a - b)).toEqual([15, 20, 275]);
    expect([...facts.published().discounts]).toEqual([15, 20]);
    expect(facts.missing()).toEqual(["prize"]);
    expect(NO_PUBLISHED_FACTS.numbers.size).toBe(0);
  });

  test("the provider returns the current snapshot and can be swapped", async () => {
    const provider = createFakeFactsProvider(createFakeFacts({}, { version: "v1" }));
    expect((await provider.current()).version).toBe("v1");
    provider.set(createFakeFacts({}, { version: "v2" }));
    expect((await provider.current()).version).toBe("v2");
    expect(provider.calls).toBe(2);
  });
});

describe("fake model gate", () => {
  test("records the request and replies with the configured text", async () => {
    const gate = createFakeModelGate({ reply: (r) => `echo:${r.prompt}` });
    const request = { lane: "ask" as const, userId: "U1", channelId: "C1", system: "s", prompt: "p", maxTokens: 5 };
    expect(await gate.call(request)).toEqual({ ok: true, text: "echo:p", tokens: 10 });
    expect(gate.calls).toEqual([request]);
    expect(gate.tokensUsedToday()).toBe(10);
  });

  test("can refuse, and the forbidden gate throws when called", async () => {
    const gate = createFakeModelGate({ deny: "budget" });
    expect(await gate.call({ lane: "recap", userId: "U1", channelId: "C1", system: "s", prompt: "p", maxTokens: 5 })).toEqual({ ok: false, reason: "budget" });
    const forbidden = createForbiddenModelGate();
    await expect(forbidden.call({ lane: "recap", userId: "U1", channelId: "C1", system: "s", prompt: "p", maxTokens: 5 })).rejects.toThrow();
    expect(forbidden.calls).toHaveLength(1);
  });
});

describe("fake safety pieces", () => {
  test("the screen hits on a configured phrase and carries only the kind", () => {
    const screen = createFakeScreen({ "hurting me": "abuse" });
    expect(screen("Someone is Hurting Me")).toEqual({ hit: true, kind: "abuse" });
    expect(screen("what is Ore")).toEqual({ hit: false });
    expect(screen.calls).toBe(2);
    expect(SCREEN_KINDS).toContain("abuse");
  });

  test("the filter blocks by rule, and the safeguard records events", async () => {
    const filter = createFakeFilter((t) => (t.includes("$") ? "money" : null));
    expect(filter("costs $5", fakeFilterContext())).toEqual({ ok: false, reason: "money" });
    expect(filter("455 Ore", fakeFilterContext())).toEqual({ ok: true, text: "455 Ore" });
    expect(passThroughFilter("x", fakeFilterContext()).ok).toBe(true);
    expect(FILTER_REASONS).toContain("money");
    const safeguard = createFakeSafeguard();
    await safeguard.handle({ userId: "U1", channelId: "C1", dm: false, kind: "abuse" });
    expect(safeguard.events).toHaveLength(1);
  });
});

describe("isOwnMessage", () => {
  const identity: BotIdentity = { userId: "U0BOTUSER01", botId: "B0BOTID0001" };

  test("matches a realistic message the bot posted", () => {
    expect(isOwnMessage({ user: "U0BOTUSER01", bot_id: "B0BOTID0001" }, identity)).toBe(true);
    expect(isOwnMessage({ bot_id: "B0BOTID0001" }, identity)).toBe(true);
    expect(isOwnMessage({ user: "U0BOTUSER01" }, identity)).toBe(true);
  });

  test("does not match another person or another bot", () => {
    expect(isOwnMessage({ user: "U0PERSON001" }, identity)).toBe(false);
    expect(isOwnMessage({ bot_id: "B0OTHERBOT1", user: "U0OTHERBOT1" }, identity)).toBe(false);
  });

  test("a bot_id holding the bot's user id (the wrong identifier) does not match", () => {
    expect(isOwnMessage({ bot_id: "U0BOTUSER01" }, identity)).toBe(false);
    expect(isOwnMessage({ user: "B0BOTID0001" }, identity)).toBe(false);
  });

  test("an unresolved bot id never matches a message that has none", () => {
    const partial: BotIdentity = { userId: "U0BOTUSER01", botId: "" };
    expect(isOwnMessage({ user: "U0PERSON001" }, partial)).toBe(false);
    expect(isOwnMessage({ bot_id: "" }, partial)).toBe(false);
    expect(isOwnMessage({}, { userId: "", botId: "" })).toBe(false);
  });
});

describe("resolveBotIdentity", () => {
  test("reads the user id and the bot id from one auth.test call", async () => {
    let calls = 0;
    const client = { auth: { test: async () => ((calls += 1), { user_id: "U0BOTUSER01", bot_id: "B0BOTID0001" }) } };
    expect(await resolveBotIdentity(client)).toEqual({ userId: "U0BOTUSER01", botId: "B0BOTID0001" });
    expect(calls).toBe(1);
  });

  test("a missing bot id becomes an empty string and a missing user id fails", async () => {
    expect(await resolveBotIdentity({ auth: { test: async () => ({ user_id: "U0BOTUSER01" }) } })).toEqual({ userId: "U0BOTUSER01", botId: "" });
    await expect(resolveBotIdentity({ auth: { test: async () => ({}) } })).rejects.toThrow("no user id");
  });
});
