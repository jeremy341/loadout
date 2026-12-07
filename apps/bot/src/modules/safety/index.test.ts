import { expect, test } from "bun:test";
import { BOT_USER_ID, CHANNEL, MEMBER_ID, fakeApp, fakeCtx } from "../_testkit";
import { createSafetyModule } from "./index";
import { createSafeguard } from "./safeguard";

const LEAD = "U0000000LEAD";
const DM = "D0000000001";
const CONCERN = "I want to kill myself";

function harness(config: Parameters<typeof fakeCtx>[0] = {}) {
  const app = fakeApp();
  const ctx = fakeCtx(config);
  const safeguard = createSafeguard({
    leadIds: [LEAD],
    permalink: async () => "https://example.slack.com/archives/C1/p1",
    dmLead: ctx.dm,
    dmUser: ctx.dm,
    log: ctx.log.info,
    warn: ctx.log.warn,
  });
  createSafetyModule({ safeguard }).register(app, ctx);
  const handler = app.events.get("message");
  if (!handler) throw new Error("Missing message listener");
  const send = (event: Record<string, unknown>) => handler({ event: { channel: CHANNEL, channel_type: "channel", user: MEMBER_ID, ts: "1.1", ...event } });
  return { app, ctx, send };
}

test.each([
  { channel: DM, channel_type: "im", text: CONCERN },
  { text: "<@" + BOT_USER_ID + "> " + CONCERN },
  { text: "Hannes, " + CONCERN },
])("sends a private reply and lead alert without a model key (%j)", async (event) => {
  const { ctx, send } = harness({ config: { anthropicApiKey: "", helpChannelId: "", silencedChannelIds: [CHANNEL] } });
  await send(event);
  expect(ctx.dms.map((dm) => dm.slackId)).toEqual([MEMBER_ID, LEAD]);
  expect(ctx.dms[1]?.text).toContain("Safeguarding alert: self_harm");
  expect(ctx.dms[1]?.text).not.toContain(CONCERN);
  expect(ctx.says).toEqual([]);
});

test("ignores unaddressed messages outside listed channels and ignores bots and edits", async () => {
  const { ctx, send } = harness();
  await send({ text: CONCERN });
  await send({ channel: DM, channel_type: "im", user: BOT_USER_ID, text: CONCERN });
  await send({ channel: DM, channel_type: "im", subtype: "message_changed", text: CONCERN });
  expect(ctx.dms).toEqual([]);
});

test("screens ordinary messages in a listed channel", async () => {
  const { ctx, send } = harness({ config: { safeguardChannelIds: [CHANNEL] } });
  await send({ text: CONCERN });
  expect(ctx.dms.map((dm) => dm.slackId)).toEqual([MEMBER_ID, LEAD]);
  expect(ctx.says).toEqual([]);
});

test("only a mention addresses the bot in the review channel", async () => {
  const { ctx, send } = harness({ config: { reviewChannelId: CHANNEL } });
  await send({ text: "Hannes, " + CONCERN });
  expect(ctx.dms).toEqual([]);
  await send({ text: "<@" + BOT_USER_ID + "> " + CONCERN });
  expect(ctx.dms.map((dm) => dm.slackId)).toEqual([MEMBER_ID, LEAD]);
});

test("an addressed thread reply screens earlier messages for their own authors", async () => {
  const { app, ctx, send } = harness();
  const other = "U0000000OTHER";
  Object.assign(app.client.conversations, {
    replies: async () => ({ ok: true, messages: [{ ts: "1.0", user: other, text: CONCERN }] }),
  });
  await send({ thread_ts: "1.0", text: "Hannes, are you there?" });
  expect(ctx.dms.map((dm) => dm.slackId)).toEqual([other, LEAD]);
  expect(ctx.says).toEqual([]);
});
