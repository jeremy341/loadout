import { describe, expect, test } from "bun:test";
import { createDeskFlow } from "./flow";
import { CHANNEL, MEMBER_ID, fakeCtx } from "../_testkit";
import type { SlackWeb } from "../../slack/app";
import { SiteError, type Ctx } from "../../types";
import { newTicketRow } from "../../site/fake";

// A desk flow over fakes: the Slack side accepts everything, and the answer function is the one a test supplies.
type FlowOpts = { updateFails?: boolean; permalink?: SlackWeb["permalink"] };

function flowWith(ctx: ReturnType<typeof fakeCtx>, answer: Ctx["answer"], sent: unknown[] = [], opts: FlowOpts = {}) {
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
    permalink: opts.permalink ?? (async () => ({ ok: false, code: "not_scripted", final: false })),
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

  // When the Docs do not cover a question, the reply links the Slack thread of a similar solved question in the help channel. The old
  // question's words are not copied, and nothing links to the reviewer page.
  test("an unanswered question links a similar solved thread in the help channel", async () => {
    const ctx = fakeCtx();
    ctx.site.similarTicket = async () => ({ id: "t9", title: "Old question", url: "/reviewer/tickets?t=t9", channelId: CHANNEL, messageTs: "1600.5" });
    const sent: unknown[] = [];
    const asked: string[] = [];
    const flow = flowWith(ctx, async () => null, sent, { permalink: async (channel, ts) => { asked.push(`${channel}/${ts}`); return { ok: true, value: "https://ws.slack.com/archives/C1/p16005" }; } });
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "How do I flash the firmware?" });
    const reply = JSON.stringify(sent);
    expect(asked).toEqual([`${CHANNEL}/1600.5`]);
    expect(reply).toContain("A similar question was solved here:");
    expect(reply).toContain("<https://ws.slack.com/archives/C1/p16005>");
    expect(reply).not.toContain("Old question");
    expect(reply).not.toContain("/reviewer/tickets");
  });

  test("a similar ticket outside the help channel, a failed lookup or a missing link adds nothing", async () => {
    const elsewhere = fakeCtx();
    elsewhere.site.similarTicket = async () => ({ id: "t9", title: null, url: "", channelId: "C0000000999", messageTs: "1600.5" });
    const failing = fakeCtx();
    failing.site.similarTicket = async () => { throw new Error("db down"); };
    const unlinked = fakeCtx();
    unlinked.site.similarTicket = async () => ({ id: "t9", title: null, url: "", channelId: CHANNEL, messageTs: "1600.5" });
    for (const [ctx, permalink] of [
      [elsewhere, undefined],
      [failing, undefined],
      [unlinked, async () => ({ ok: false as const, code: "message_not_found", final: false })],
    ] as const) {
      const sent: unknown[] = [];
      const flow = flowWith(ctx, async () => null, sent, { permalink });
      await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "How do I flash the firmware?" });
      expect(JSON.stringify(sent)).toContain("A helper will answer this one.");
      expect(JSON.stringify(sent)).not.toContain("similar question");
    }
  });

  test("a question the Docs answer does not look for a similar ticket", async () => {
    const ctx = fakeCtx();
    let lookups = 0;
    ctx.site.similarTicket = async () => { lookups += 1; return null; };
    const flow = flowWith(ctx, async () => ({ text: "Flash it from the Docs page.", links: [] }));
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "How do I flash the firmware?" });
    expect(lookups).toBe(0);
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

// A flow whose Slack side records every call by name, for the tests below.
function recordingFlow(ctx: ReturnType<typeof fakeCtx>, answer: Ctx["answer"], sleeps: number[] = []) {
  const calls: { method: string; args: unknown[] }[] = [];
  const rec = (method: string, value: unknown) => async (...args: unknown[]) => {
    calls.push({ method, args });
    return value;
  };
  const web = {
    say: rec("say", { ts: "1700.2" }),
    post: rec("post", { ok: true, value: { ts: "1700.3" } }),
    update: rec("update", { ok: true, value: { ts: "1700.2" } }),
    react: rec("react", { ok: true, value: null }),
    unreact: rec("unreact", { ok: true, value: null }),
    ephemeral: rec("ephemeral", { ok: true, value: null }),
    remove: rec("remove", { ok: true, value: null }),
    openModal: rec("openModal", { ok: true, value: null }),
    dm: rec("dm", { ok: true }),
  } as unknown as SlackWeb;
  const flow = createDeskFlow({
    helpChannel: CHANNEL, siteBaseUrl: "https://site.test", botUserId: "U0000000001", emoji: { open: "eyes", resolved: "white_check_mark" },
    site: ctx.site, web, log: ctx.log, stats: ctx.stats, now: ctx.now, sleep: async (ms) => { sleeps.push(ms); ctx.clock.now = new Date(ctx.clock.now.getTime() + ms); }, isHelper: ctx.isHelper, answer,
  });
  return { flow, calls };
}

const textsOf = (calls: { method: string; args: unknown[] }[], method: string) =>
  calls.filter((c) => c.method === method).map((c) => (c.args[0] as { text?: string }).text);

describe("desk docs notices", () => {
  test("a notice is not posted as an answer and is not counted", async () => {
    const ctx = fakeCtx();
    const { flow, calls } = recordingFlow(ctx, async () => ({ text: "That detail is not published yet.", links: [], notice: true }));
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "What is the prize pool this year?" });
    expect(textsOf(calls, "update")).toEqual(["A helper will answer this one."]);
    expect(ctx.stats.answeredFromDocs).toBe(0);
    expect(ctx.stats.ticketsOpened).toBe(1);
  });

  test("a real answer is still posted and counted", async () => {
    const ctx = fakeCtx();
    const { flow, calls } = recordingFlow(ctx, async () => ({ text: "Ore is earned by shipping.", links: [] }));
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "How do I earn Ore?" });
    expect(textsOf(calls, "update")).toEqual(["Ore is earned by shipping."]);
    expect(ctx.stats.answeredFromDocs).toBe(1);
  });
});

describe("desk ticket creation failures", () => {
  test("a permanent refusal stops at once, says no ticket was opened and takes the open reaction off", async () => {
    const ctx = fakeCtx();
    let tries = 0;
    ctx.site.createTicket = async () => {
      tries += 1;
      throw new SiteError("invalid_request", 400);
    };
    const sleeps: number[] = [];
    const { flow, calls } = recordingFlow(ctx, async () => null, sleeps);
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "How do I flash the firmware?" });
    expect(tries).toBe(1);
    expect(sleeps).toEqual([]);
    expect(textsOf(calls, "update")).toEqual(["I could not open a ticket for this. Please ping a helper so they see it."]);
    expect(calls.find((c) => c.method === "unreact")?.args).toEqual([CHANNEL, "1700.1", "eyes"]);
    expect(ctx.stats.ticketsOpened).toBe(0);
  });

  test("a rate limit is retried, and giving up after the window says so instead of promising more tries", async () => {
    const ctx = fakeCtx();
    let tries = 0;
    ctx.site.createTicket = async () => {
      tries += 1;
      throw new SiteError("rate_limited", 429);
    };
    const { flow, calls } = recordingFlow(ctx, async () => null);
    await flow.handleQuestion({ channel: CHANNEL, ts: "1700.1", user: MEMBER_ID, text: "How do I flash the firmware?" });
    expect(tries).toBeGreaterThan(10);
    const updates = textsOf(calls, "update");
    expect(updates[0]).toContain("I will keep trying");
    expect(updates.at(-1)).toBe("I could not open a ticket for this. Please ping a helper so they see it.");
    expect(calls.some((c) => c.method === "unreact")).toBe(true);
  });
});

describe("desk thread replies", () => {
  test("a reply that is only a file is kept with a short placeholder text", async () => {
    const ctx = fakeCtx();
    ctx.site.findTicketByMessage = async () => newTicketRow({ channelId: CHANNEL, messageTs: "1700.1", authorSlackId: MEMBER_ID, text: "q" }, "t1", "1700.1");
    const { flow } = recordingFlow(ctx, async () => null);
    await flow.handleThreadMessage({ channel: CHANNEL, ts: "1700.5", thread_ts: "1700.1", user: MEMBER_ID, text: "  ", hasFile: true });
    const added = ctx.site.calls.filter((c) => c.method === "addTicketMessage");
    expect(added).toHaveLength(1);
    expect((added[0]?.args[1] as { text: string }).text).toBe("(file)");
  });

  test("a reply with no words and no file is skipped quietly", async () => {
    const ctx = fakeCtx();
    let lookups = 0;
    ctx.site.findTicketByMessage = async () => {
      lookups += 1;
      return null;
    };
    const { flow } = recordingFlow(ctx, async () => null);
    await flow.handleThreadMessage({ channel: CHANNEL, ts: "1700.5", thread_ts: "1700.1", user: MEMBER_ID, text: "" });
    expect(lookups).toBe(0);
    expect(ctx.site.calls.some((c) => c.method === "addTicketMessage")).toBe(false);
  });
});

describe("desk feedback", () => {
  const HELPER = "U0000000002";
  const ticketCtx = (status: "open" | "closed") => {
    const ctx = fakeCtx({ helpers: [HELPER] });
    const ticket = { ...newTicketRow({ channelId: CHANNEL, messageTs: "1700.1", authorSlackId: MEMBER_ID, text: "q" }, "t1", "1700.1"), status };
    ctx.site.findTicketByMessage = async () => ticket;
    ctx.site.getTicket = async () => ticket;
    ctx.site.updateTicket = async () => ticket;
    return ctx;
  };
  const reply = (text: string) => ({ channel: CHANNEL, ts: "1700.5", thread_ts: "1700.1", user: HELPER, text });

  test("the resolved note names who resolved and the reopen note names who reopened", async () => {
    const open = recordingFlow(ticketCtx("open"), async () => null);
    await open.flow.resolveByButton("t1", HELPER, CHANNEL);
    expect(String(textsOf(open.calls, "post")[0])).toStartWith(`<@${HELPER}> Marked as resolved`);
    const closed = recordingFlow(ticketCtx("closed"), async () => null);
    await closed.flow.handleThreadMessage(reply("?reopen"));
    expect(textsOf(closed.calls, "post")).toEqual([`<@${HELPER}> reopened this.`]);
  });

  test("resolving a resolved ticket and reopening an open one say so", async () => {
    const closed = recordingFlow(ticketCtx("closed"), async () => null);
    await closed.flow.handleThreadMessage(reply("?resolve"));
    await closed.flow.resolveByButton("t1", HELPER, CHANNEL);
    expect(textsOf(closed.calls, "ephemeral")).toEqual(["This ticket is already resolved.", "This ticket is already resolved."]);
    const open = recordingFlow(ticketCtx("open"), async () => null);
    await open.flow.reopenByButton("t1", HELPER, CHANNEL);
    expect(textsOf(open.calls, "ephemeral")).toEqual(["This ticket is already open."]);
  });

  test("an unknown macro lists the valid ones and is not kept; a sentence that starts with a question mark is", async () => {
    const ctx = ticketCtx("open");
    const { flow, calls } = recordingFlow(ctx, async () => null);
    await flow.handleThreadMessage(reply("?resovle"));
    expect(String(textsOf(calls, "ephemeral")[0])).toContain("?resolve");
    expect(ctx.site.calls.some((c) => c.method === "addTicketMessage")).toBe(false);
    await flow.handleThreadMessage(reply("?? did you try another cable"));
    expect(textsOf(calls, "ephemeral")).toHaveLength(1);
  });
});
