import { describe, expect, test } from "bun:test";
import { createDeskFlow } from "./flow";
import { CHANNEL, MEMBER_ID, fakeCtx } from "../_testkit";
import type { SlackWeb } from "../../slack/app";
import type { Ctx } from "../../types";

// A desk flow over fakes: the Slack side accepts everything, and the answer function is the one a test supplies.
function flowWith(ctx: ReturnType<typeof fakeCtx>, answer: Ctx["answer"], sent: unknown[] = [], opts: { updateFails?: boolean } = {}) {
  const web = {
    unreact: async () => ({ ok: true, value: null }),
    say: async () => ({ ts: "1700.2" }),
    post: async (args: unknown) => { sent.push(args); return { ok: true, value: { ts: "1700.2" } }; },
    update: async (args: unknown) => {
      if (opts.updateFails) return { ok: false, code: "message_not_found", final: false };
      sent.push(args);
      return { ok: true, value: { ts: "1700.2" } };
    }, ephemeral: async () => ({ ok: true, value: null }),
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

  test("a 40,000 character message reaches the answerer capped to the ticket limit", async () => {
    const ctx = fakeCtx();
    const asked: number[] = [];
    const flow = flowWith(ctx, async (question) => { asked.push(question.length); return null; });
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "a ".repeat(20_000) });
    // Cut text is trimmed at the end, so a cut that lands after a space is one character short.
    expect(asked).toHaveLength(1);
    expect(asked[0]).toBeGreaterThan(3990);
    expect(asked[0]).toBeLessThanOrEqual(4000);
  });

  // The site's similar-ticket link pointed at /reviewer/tickets?t=, a staff page that does not read t (and is not served on the main
  // host), so the reply no longer looks one up or links to it.
  test("the reply carries no similar-ticket link", async () => {
    const ctx = fakeCtx();
    let lookups = 0;
    ctx.site.similarTicket = async () => {
      lookups += 1;
      return { id: "t9", title: "Old question", url: "/reviewer/tickets?t=t9" };
    };
    const sent: unknown[] = [];
    const flow = flowWith(ctx, async () => null, sent);
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "How do I flash the firmware?" });
    expect(lookups).toBe(0);
    expect(sent.length).toBeGreaterThan(0);
    expect(JSON.stringify(sent)).not.toContain("/reviewer/tickets");
  });

  test("when the placeholder cannot be edited, the reply with its Resolve button is posted in the thread instead", async () => {
    const ctx = fakeCtx();
    const sent: unknown[] = [];
    const flow = flowWith(ctx, async () => null, sent, { updateFails: true });
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "How do I flash the firmware?" });
    const posted = sent as { channel: string; threadTs?: string; blocks?: unknown }[];
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ channel: CHANNEL, threadTs: "1700.1" });
    expect(JSON.stringify(posted[0]?.blocks)).toContain("desk_resolve");
  });
});
