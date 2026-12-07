import { describe, expect, test } from "bun:test";
import { createDeskFlow } from "./flow";
import { CHANNEL, MEMBER_ID, fakeCtx } from "../_testkit";
import type { SlackWeb } from "../../slack/app";
import type { Ctx } from "../../types";

// A desk flow over fakes: the Slack side accepts everything, and the answer function is the one a test supplies.
function flowWith(ctx: ReturnType<typeof fakeCtx>, answer: Ctx["answer"]) {
  const web = {
    unreact: async () => ({ ok: true, value: null }),
    say: async () => ({ ts: "1700.2" }), post: async () => ({ ok: true, value: { ts: "1700.2" } }),
    update: async () => ({ ok: true, value: { ts: "1700.2" } }), ephemeral: async () => ({ ok: true, value: null }),
    dm: async () => ({ ok: true }), remove: async () => ({ ok: true, value: null }),
    openModal: async () => ({ ok: true, value: null }), react: async () => ({ ok: true, value: null }),
  } as unknown as SlackWeb;
  return createDeskFlow({
    helpChannel: CHANNEL, siteBaseUrl: "https://site.test", botUserId: "U0000000001", emoji: { open: "eyes", resolved: "white_check_mark" },
    site: ctx.site, web, log: ctx.log, stats: ctx.stats, now: ctx.now, sleep: async () => {}, isHelper: ctx.isHelper, answer,
  });
}

describe("desk model asker", () => {
  test("passes the asker and channel into the shared answer path", async () => {
    const ctx = fakeCtx();
    const seen: unknown[] = [];
    const flow = flowWith(ctx, async (_question, asker) => { seen.push(asker); return null; });
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "How do Docs work?" });
    expect(seen).toEqual([{ lane: "desk", userId: MEMBER_ID, channelId: CHANNEL }]);
  });

  test("a 40,000 character message reaches the answerer capped to the ticket limit, and the similar-ticket lookup gets the short form", async () => {
    const ctx = fakeCtx();
    const asked: number[] = [];
    const similar: number[] = [];
    ctx.site.similarTicket = async (text) => { similar.push(text.length); return null; };
    const flow = flowWith(ctx, async (question) => { asked.push(question.length); return null; });
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "a ".repeat(20_000) });
    // Cut text is trimmed at the end, so a cut that lands after a space is one character short.
    expect(asked).toHaveLength(1);
    expect(asked[0]).toBeGreaterThan(3990);
    expect(asked[0]).toBeLessThanOrEqual(4000);
    expect(similar).toHaveLength(1);
    expect(similar[0]).toBeGreaterThan(990);
    expect(similar[0]).toBeLessThanOrEqual(1000);
  });
});
