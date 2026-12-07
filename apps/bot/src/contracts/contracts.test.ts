import { describe, expect, test } from "bun:test";
import { createFakeFilter, createFakeModelGate, createFakeSafeguard, createFakeScreen, createForbiddenModelGate, fakeFilterContext, passThroughFilter } from "./fakes";
import { isOwnMessage, resolveBotIdentity, type BotIdentity } from "./identity";
import { FILTER_REASONS, SCREEN_KINDS } from "./safety";

describe("fake model gate", () => {
  test("records the request and replies with the configured text", async () => {
    const gate = createFakeModelGate({ reply: (r) => `echo:${r.prompt}` });
    const request = { lane: "recap" as const, userId: "U1", channelId: "C1", system: "s", prompt: "p", maxTokens: 5 };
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
