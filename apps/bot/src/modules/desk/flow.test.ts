import { describe, expect, test } from "bun:test";
import { createDeskFlow } from "./flow";
import { CHANNEL, MEMBER_ID, fakeCtx } from "../_testkit";
import type { SlackWeb } from "../../slack/app";

// A desk flow over a recording site and successful Slack calls.
function flowWith(ctx: ReturnType<typeof fakeCtx>) {
  const web = {
    unreact: async () => ({ ok: true, value: null }),
    say: async () => ({ ts: "1700.2" }), post: async () => ({ ok: true, value: { ts: "1700.2" } }),
    update: async () => ({ ok: true, value: { ts: "1700.2" } }), ephemeral: async () => ({ ok: true, value: null }),
    dm: async () => ({ ok: true }), remove: async () => ({ ok: true, value: null }),
    openModal: async () => ({ ok: true, value: null }), react: async () => ({ ok: true, value: null }),
  } as unknown as SlackWeb;
  return createDeskFlow({
    helpChannel: CHANNEL, siteBaseUrl: "https://site.test", botUserId: "U0000000001", emoji: { open: "eyes", resolved: "white_check_mark" },
    site: ctx.site, web, log: ctx.log, stats: ctx.stats, now: ctx.now, sleep: async () => {}, isHelper: ctx.isHelper,
  });
}

describe("desk intake", () => {
  test("a 40,000 character message sends only the short form to similar-ticket lookup", async () => {
    const ctx = fakeCtx();
    const similar: number[] = [];
    ctx.site.similarTicket = async (text) => { similar.push(text.length); return null; };
    const flow = flowWith(ctx);
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "a ".repeat(20_000) });
    // Cut text is trimmed at the end, so a cut that lands after a space is one character short.
    expect(similar).toHaveLength(1);
    expect(similar[0]).toBeGreaterThan(990);
    expect(similar[0]).toBeLessThanOrEqual(1000);
  });
});
