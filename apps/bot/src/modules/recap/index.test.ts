import { describe, expect, test } from "bun:test";
import { createFakeModelGate } from "../../contracts/fakes";
import { BOT_USER_ID, CHANNEL, MEMBER_ID, fakeApp, fakeCtx } from "../_testkit";
import { createRecapModule, type RecapOptions } from "./index";
import { REPLY_FAILED } from "./run";

const silentSafeguard: RecapOptions["safeguard"] = { async handle() {} };
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

function recapOptions(): RecapOptions {
  return { safeguard: silentSafeguard, screen: () => ({ hit: false }), filter: (text) => ({ ok: true, text }) };
}

describe("recap module", () => {
  test("registers nothing when no channel is listed", () => {
    const app = fakeApp();
    createRecapModule(recapOptions()).register(app, fakeCtx({ config: { recapChannelIds: [] } }));
    expect(app.events.size).toBe(0);
  });

  test("a recap request in a listed channel gets a private reply", async () => {
    const recapApp = fakeApp();
    recapApp.history = [{ ts: "1700.10", user: MEMBER_ID, text: "kites are fun" }];
    const ai = createFakeModelGate({ reply: "- Someone talked about kites" });
    const ctx = fakeCtx({ config: { anthropicApiKey: "sk-test", recapChannelIds: [CHANNEL] }, ai });
    createRecapModule(recapOptions()).register(recapApp, ctx);

    const event = { channel: CHANNEL, channel_type: "channel", user: MEMBER_ID, text: "Hannes:recap 2h", ts: "1700.99" };
    await recapApp.events.get("message")?.({ event });
    await settle();

    expect(ai.calls).toHaveLength(1);
    expect(recapApp.ephemerals).toHaveLength(1);
    expect(recapApp.ephemerals[0]).toMatchObject({ channel: CHANNEL, user: MEMBER_ID });
    expect(recapApp.ephemerals[0]?.text).toContain("- Someone talked about kites");
    expect(ctx.says).toEqual([]);
    expect(recapApp.posts).toEqual([]);
  });

  test("a timeframe it cannot read gets a short hint, privately, and no model call", async () => {
    const app = fakeApp();
    const ai = createFakeModelGate();
    const ctx = fakeCtx({ config: { anthropicApiKey: "sk-test", recapChannelIds: [CHANNEL] }, ai });
    createRecapModule(recapOptions()).register(app, ctx);
    await app.events.get("message")?.({ event: { channel: CHANNEL, user: MEMBER_ID, text: "Hannes:recap soon", ts: "1700.98" } });
    await settle();
    expect(app.ephemerals).toHaveLength(1);
    expect(app.ephemerals[0]?.text).toContain("today");
    expect(ai.calls).toEqual([]);
  });

  test("a refused private reply is sent as a direct message, never posted in the channel", async () => {
    const app = fakeApp();
    app.ephemeralFails = true;
    app.history = [{ ts: "1700.10", user: MEMBER_ID, text: "kites" }];
    const ctx = fakeCtx({ config: { anthropicApiKey: "sk-test", recapChannelIds: [CHANNEL] }, ai: createFakeModelGate({ reply: "- Kites" }) });
    createRecapModule(recapOptions()).register(app, ctx);
    await app.events.get("message")?.({ event: { channel: CHANNEL, user: MEMBER_ID, text: "Hannes:recap", ts: "1700.99" } });
    await settle();
    expect(ctx.dms).toHaveLength(1);
    expect(ctx.dms[0]?.slackId).toBe(MEMBER_ID);
    expect(app.posts).toEqual([]);
    expect(ctx.says).toEqual([]);
  });

  test("a message in a channel that is not listed is ignored, and the bot's own posts are never read", async () => {
    const app = fakeApp();
    const ai = createFakeModelGate();
    const ctx = fakeCtx({ config: { anthropicApiKey: "sk-test", recapChannelIds: ["C0000000OTHER"] }, ai });
    createRecapModule(recapOptions()).register(app, ctx);
    await app.events.get("message")?.({ event: { channel: CHANNEL, user: MEMBER_ID, text: "Hannes:recap", ts: "1700.97" } });
    await app.events.get("message")?.({ event: { channel: "C0000000OTHER", user: BOT_USER_ID, text: "Hannes:recap", ts: "1700.96" } });
    await settle();
    expect(app.ephemerals).toEqual([]);
    expect(ai.calls).toEqual([]);
  });

  test("the failure line is the neutral one", () => {
    expect(REPLY_FAILED).toBe("I could not make a recap just now. Try again later.");
  });
});
