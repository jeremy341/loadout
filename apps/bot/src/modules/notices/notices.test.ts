import { describe, expect, test } from "bun:test";
import { createSlackWeb, type SlackClient, type SlackWeb } from "../../slack/app";
import { SiteError } from "../../types";
import { newTicketRow } from "../../site/fake";
import { fakeApp, fakeCtx, fakeSite, type FakeCtx } from "../_testkit";
import { dmReply } from "./index";
import { ordersReply, parseOrdersCommand } from "./orders";
import { POLL_INTERVAL_MS, POLL_JITTER_MS, composeText, createOutboxPoller, deliverItem, routeItem } from "./outbox";

const EMOJI = { open: "eyes", resolved: "white_check_mark" };
const TICKET_CHANNEL = "C0000000042";
const TICKET_TS = "1700000000.000100";
const INVITE_MAIN = "C0000000077";
const INVITE_REVIEW = "C0000000088";

const item = (partial: Partial<{ id: string; kind: string; slackId: string; text: string; href: string | null }> = {}) => ({
  id: "o1",
  kind: "dm",
  slackId: "U0000000004",
  text: "Your ship was approved.",
  href: null,
  ...partial,
});

// The real Slack helper over the fake client, with no pacing, so tests see every call the bot would make.
function harness(ctx: FakeCtx = fakeCtx()) {
  const app = fakeApp();
  const web = createSlackWeb(app.client as unknown as SlackClient, { log: ctx.log, sleep: async () => {} });
  return { ctx, app, web, deps: { ctx, site: ctx.site, web, emoji: EMOJI } };
}

describe("routing and text", () => {
  test("ticket replies go to threads and retired rows have no delivery", () => {
    expect(routeItem({ kind: "ticket-reply:helper", slackId: "C1", href: "1700.1" })).toEqual({ type: "thread", channel: "C1", threadTs: "1700.1" });
    expect(routeItem({ kind: "announcement", slackId: "", href: null })).toEqual({ type: "retired" });
    expect(routeItem({ kind: "ship", slackId: "U1", href: null })).toEqual({ type: "dm" });
  });

  test("the new families route by their kind, and a malformed kind still reaches its own route, never a DM", () => {
    expect(routeItem({ kind: "ticket-resolved:tk_1", slackId: "C1", href: null })).toEqual({ type: "ticket-resolved", ticketId: "tk_1" });
    expect(routeItem({ kind: "ticket-resolved", slackId: "C1", href: null })).toEqual({ type: "ticket-resolved", ticketId: "" });
    expect(routeItem({ kind: "ticket-resolved:", slackId: "C1", href: null })).toEqual({ type: "ticket-resolved", ticketId: "" });
    expect(routeItem({ kind: "channel-invite:main", slackId: "U1", href: null })).toEqual({ type: "invite", target: "main" });
    expect(routeItem({ kind: "channel-invite:review", slackId: "U1", href: null })).toEqual({ type: "invite", target: "review" });
    expect(routeItem({ kind: "channel-invite:other", slackId: "U1", href: null })).toEqual({ type: "invite", target: "other" });
    expect(routeItem({ kind: "channel-invite", slackId: "U1", href: null })).toEqual({ type: "invite", target: "" });
    // A kind that only shares a prefix is not one of the families.
    expect(routeItem({ kind: "channel-invitex", slackId: "U1", href: null })).toEqual({ type: "dm" });
  });

  test("site paths get the base URL, full links stay as they are", () => {
    expect<string>(composeText("Hi", "/dashboard", "https://site.test/")).toBe("Hi\n<https://site.test/dashboard>");
    expect<string>(composeText("Hi", "https://other.test/x", "https://site.test")).toBe("Hi\n<https://other.test/x>");
    expect<string>(composeText("Hi", null, "https://site.test")).toBe("Hi");
  });
});

describe("deliverItem", () => {
  test("a DM is sent with its link and acknowledged", async () => {
    const h = harness();
    const outcome = await deliverItem(item({ href: "/dashboard" }), h.deps);
    expect(outcome).toBe("sent");
    expect(h.ctx.dms[0]).toEqual({ slackId: "U0000000004", text: "Your ship was approved.\n<https://site.test/dashboard>" });
    expect(h.ctx.site.acked).toEqual(["o1"]);
  });

  test("a failed DM is reported with the final flag from the DM result", async () => {
    const h = harness(fakeCtx({ dmResult: { ok: false, code: "user_not_found", final: true } }));
    await deliverItem(item(), h.deps);
    expect(h.ctx.site.failed).toEqual([{ id: "o1", code: "user_not_found", final: true }]);
    expect(h.ctx.site.acked).toEqual([]);
  });

  test("ticket replies post into the thread", async () => {
    const h = harness();
    const calls: Parameters<SlackWeb["post"]>[0][] = [];
    const originalPost = h.web.post;
    h.web.post = async (args) => {
      calls.push(args);
      return originalPost(args);
    };
    await deliverItem(item({ kind: "ticket-reply:helper", slackId: "C0000000009", href: "1700.5", text: "Try this." }), h.deps);
    expect<unknown>(calls[0]).toEqual({ channel: "C0000000009", text: "Try this.", threadTs: "1700.5" });
    expect(h.app.posts[0]).toEqual({ channel: "C0000000009", text: "Try this." });
    expect(h.ctx.dms).toEqual([]);
    expect(h.ctx.site.acked).toEqual(["o1"]);
  });

  test("a ticket reply is acknowledged with the time Slack gave it", async () => {
    const acks: unknown[][] = [];
    const h = harness(fakeCtx({ site: { ackOutbox: async (...args: unknown[]) => void acks.push(args) } }));
    await deliverItem(item({ kind: "ticket-reply:tk_1", slackId: "C0000000009", href: "1700.5" }), h.deps);
    await deliverItem(item({ id: "o2" }), h.deps);
    expect(acks).toEqual([["o1", "1700000000.000001"], ["o2", undefined]]);
  });

  test("a post that came back without a usable time is still acknowledged, without one", async () => {
    const acks: unknown[][] = [];
    const h = harness(fakeCtx({ site: { ackOutbox: async (...args: unknown[]) => void acks.push(args) } }));
    h.web.post = async () => ({ ok: true, value: { ts: "" } });
    await deliverItem(item({ kind: "ticket-reply:tk_1", slackId: "C0000000009", href: "1700.5" }), h.deps);
    expect(acks).toEqual([["o1", undefined]]);
  });

  test("a retired outbox row is failed permanently without a post or DM", async () => {
    const h = harness();
    await deliverItem(item({ kind: "announcement", slackId: "U0000000004" }), h.deps);
    expect(h.ctx.site.failed).toEqual([{ id: "o1", code: "unsupported_kind", final: true }]);
    expect(h.ctx.says).toEqual([]);
    expect(h.ctx.dms).toEqual([]);
  });
});

describe("channel posts", () => {
  const post = (partial = {}) => item({ kind: "channel-post:code-host", slackId: "C0000000042", text: ["Pushed to main: 1 commit", "abc1234 see evil.com <!channel>"].join(String.fromCharCode(10)), ...partial });

  test("goes into the named channel, with mentions and bare domains defused", async () => {
    const h = harness();
    await deliverItem(post(), h.deps);
    expect(h.app.posts[0]?.channel).toBe("C0000000042");
    expect(h.app.posts[0]?.text).not.toContain("<!channel>");
    expect(h.app.posts[0]?.text).not.toContain("evil.com");
    expect(h.ctx.dms).toEqual([]);
    expect(h.ctx.site.acked).toEqual(["o1"]);
  });

  test("a target that is not a channel fails for good and posts nothing", async () => {
    const h = harness();
    await deliverItem(post({ slackId: "U0000000004" }), h.deps);
    expect(h.ctx.says).toEqual([]);
    expect(h.app.posts).toEqual([]);
    expect(h.ctx.site.failed).toEqual([{ id: "o1", code: "bad_item", final: true }]);
  });

  test("a Slack refusal keeps its code and finality in the outbox report", async () => {
    const h = harness();
    h.web.post = async () => ({ ok: false, code: "channel_not_found", final: true });
    await deliverItem(post(), h.deps);
    expect(h.ctx.site.failed).toEqual([{ id: "o1", code: "channel_not_found", final: true }]);
    expect(h.ctx.site.acked).toEqual([]);
  });
});

describe("ticket resolved from the site", () => {
  const closedTicket = (status: "open" | "closed" = "closed") => ({
    ...newTicketRow({ channelId: TICKET_CHANNEL, messageTs: TICKET_TS, authorSlackId: "U0000000004", text: "help" }, "tk_1", "2026-12-07T10:00:00.000Z"),
    status,
  });
  const resolved = (partial: Partial<{ id: string; kind: string; slackId: string; text: string; href: string | null }> = {}) =>
    item({ kind: "ticket-resolved:tk_1", slackId: TICKET_CHANNEL, href: TICKET_TS, text: "U0000000005", ...partial });

  test("a closed ticket gets the resolved note in its thread, the reaction swapped, and no second close", async () => {
    // The site has already closed the ticket. If the bot tried to close or write it again, this write would throw.
    const reclose = async (): Promise<never> => {
      throw new Error("the ticket must not be written again");
    };
    const h = harness(fakeCtx({ site: { getTicket: async () => closedTicket(), updateTicket: reclose, recordAudit: reclose } }));
    expect(await deliverItem(resolved(), h.deps)).toBe("sent");
    expect(h.app.posts).toEqual([{ channel: TICKET_CHANNEL, text: expect.stringContaining("Marked as resolved") }]);
    expect(h.app.posts[0]?.text).toContain("<@U0000000005>");
    expect(h.app.reactionsRemoved.map((r) => r.name)).toEqual(["eyes"]);
    expect(h.app.reactionsAdded.map((r) => r.name)).toEqual(["white_check_mark"]);
    expect(h.ctx.site.acked).toEqual(["o1"]);
  });

  test("a resolver that is not a user id leaves the note unmentioned", async () => {
    const h = harness(fakeCtx({ site: { getTicket: async () => closedTicket() } }));
    await deliverItem(resolved({ text: "resolved" }), h.deps);
    expect(h.app.posts[0]?.text).not.toContain("<@");
    expect(h.app.posts[0]?.text).toContain("Marked as resolved");
  });

  test("a ticket reopened since is acknowledged and nothing is posted", async () => {
    const h = harness(fakeCtx({ site: { getTicket: async () => closedTicket("open") } }));
    expect(await deliverItem(resolved(), h.deps)).toBe("sent");
    expect(h.app.posts).toEqual([]);
    expect(h.app.reactionsAdded).toEqual([]);
    expect(h.ctx.site.acked).toEqual(["o1"]);
  });

  test("a ticket that does not exist fails final as not_found", async () => {
    const h = harness(fakeCtx({ site: { getTicket: async () => null } }));
    await deliverItem(resolved(), h.deps);
    expect(h.ctx.site.failed).toEqual([{ id: "o1", code: "not_found", final: true }]);
    expect(h.app.posts).toEqual([]);
  });

  test("a channel or timestamp that disagrees with the ticket fails final as bad_item", async () => {
    const h = harness(fakeCtx({ site: { getTicket: async () => closedTicket() } }));
    await deliverItem(resolved({ href: "1700000000.999999" }), h.deps);
    expect(h.ctx.site.failed).toEqual([{ id: "o1", code: "bad_item", final: true }]);
    expect(h.app.posts).toEqual([]);
  });

  test("a malformed item fails final as bad_item and never reads the ticket or posts", async () => {
    const h = harness();
    await deliverItem(resolved({ kind: "ticket-resolved:" }), h.deps);
    await deliverItem(resolved({ kind: "ticket-resolved:tk_1", href: null }), h.deps);
    await deliverItem(resolved({ slackId: "U0000000004" }), h.deps);
    expect(h.ctx.site.failed.map((f) => f.code)).toEqual(["bad_item", "bad_item", "bad_item"]);
    expect(h.ctx.site.calls.some((c) => c.method === "getTicket")).toBe(false);
    expect(h.app.posts).toEqual([]);
    expect(h.ctx.dms).toEqual([]);
  });

  test("a refused post fails for retry, not final", async () => {
    const h = harness(fakeCtx({ site: { getTicket: async () => closedTicket() } }));
    h.app.postFails = true;
    await deliverItem(resolved(), h.deps);
    expect(h.ctx.site.failed).toEqual([{ id: "o1", code: "unknown", final: false }]);
    expect(h.ctx.site.acked).toEqual([]);
  });

  test("a failed site read throws, so the poller records a retryable failure", async () => {
    const h = harness(fakeCtx({ site: { getTicket: async () => { throw new SiteError("network", 0); } } }));
    await expect(deliverItem(resolved(), h.deps)).rejects.toThrow();
    expect(h.app.posts).toEqual([]);
  });
});

describe("channel invites", () => {
  const invite = (kind: string, partial: Partial<{ slackId: string; text: string }> = {}) =>
    item({ kind, slackId: "U0000000004", text: "invite", href: null, ...partial });

  test("the main invite goes to the main channel and is acknowledged", async () => {
    const h = harness(fakeCtx({ config: { inviteMainChannelId: INVITE_MAIN } }));
    expect(await deliverItem(invite("channel-invite:main"), h.deps)).toBe("sent");
    expect(h.app.invites).toEqual([{ channel: INVITE_MAIN, users: "U0000000004" }]);
    expect(h.ctx.site.acked).toEqual(["o1"]);
  });

  test("the review invite goes to the review channel", async () => {
    const h = harness(fakeCtx({ config: { reviewChannelId: INVITE_REVIEW } }));
    await deliverItem(invite("channel-invite:review"), h.deps);
    expect(h.app.invites).toEqual([{ channel: INVITE_REVIEW, users: "U0000000004" }]);
  });

  test("a channel that is not configured fails final as no_channel, and nothing is invited", async () => {
    const h = harness(fakeCtx({ config: { inviteMainChannelId: "", reviewChannelId: "" } }));
    await deliverItem(invite("channel-invite:main"), h.deps);
    await deliverItem(invite("channel-invite:review"), h.deps);
    expect(h.ctx.site.failed).toEqual([
      { id: "o1", code: "no_channel", final: true },
      { id: "o1", code: "no_channel", final: true },
    ]);
    expect(h.app.invites).toEqual([]);
  });

  test("already in the channel counts as invited", async () => {
    const h = harness(fakeCtx({ config: { inviteMainChannelId: INVITE_MAIN } }));
    h.app.inviteError = "already_in_channel";
    expect(await deliverItem(invite("channel-invite:main"), h.deps)).toBe("sent");
    expect(h.ctx.site.failed).toEqual([]);
  });

  test("each permanent refusal fails final with its own code", async () => {
    const codes = ["user_not_found", "user_is_restricted", "cant_invite_self", "missing_scope", "not_in_channel", "channel_not_found"];
    for (const code of codes) {
      const h = harness(fakeCtx({ config: { inviteMainChannelId: INVITE_MAIN } }));
      h.app.inviteError = code;
      await deliverItem(invite("channel-invite:main"), h.deps);
      expect(h.ctx.site.failed).toEqual([{ id: "o1", code, final: true }]);
    }
  });

  test("any other refusal is retried, not final", async () => {
    const h = harness(fakeCtx({ config: { inviteMainChannelId: INVITE_MAIN } }));
    h.app.inviteError = "internal_error";
    await deliverItem(invite("channel-invite:main"), h.deps);
    expect(h.ctx.site.failed).toEqual([{ id: "o1", code: "internal_error", final: false }]);
  });

  test("a malformed target or person fails final as bad_item", async () => {
    const h = harness(fakeCtx({ config: { inviteMainChannelId: INVITE_MAIN, reviewChannelId: INVITE_REVIEW } }));
    await deliverItem(invite("channel-invite:other"), h.deps);
    await deliverItem(invite("channel-invite"), h.deps);
    await deliverItem(invite("channel-invite:main", { slackId: "not-a-user" }), h.deps);
    expect(h.ctx.site.failed.map((f) => f.code)).toEqual(["bad_item", "bad_item", "bad_item"]);
    expect(h.app.invites).toEqual([]);
  });

  test("the item's text is never posted anywhere", async () => {
    const h = harness(fakeCtx({ config: { inviteMainChannelId: INVITE_MAIN } }));
    await deliverItem(invite("channel-invite:main", { text: "Secret wording" }), h.deps);
    expect(h.app.posts).toEqual([]);
    expect(h.ctx.says).toEqual([]);
    expect(h.ctx.dms).toEqual([]);
  });
});

describe("poller", () => {
  // A restart must not cut between a Slack post and its ack, or the item is posted again after the lease.
  test("drain lets the item in flight finish its post and ack, starts no further item, and stops the poll", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let acks = 0;
    const h = harness(fakeCtx({
      site: {
        outboxItems: [item({ id: "a" }), item({ id: "b" })],
        ackOutbox: async () => {
          acks += 1;
          if (acks === 1) await held;
        },
      },
    }));
    let cleared = 0;
    const poller = createOutboxPoller({ ctx: h.ctx, web: h.web, emoji: EMOJI, random: () => 0, setTimer: () => 1, clearTimer: () => { cleared += 1; } });
    poller.start();
    const ticking = poller.tick();
    await Bun.sleep(5);
    let drained = false;
    const draining = poller.drain(1_000).then(() => { drained = true; });
    await Bun.sleep(5);
    expect(drained).toBe(false);
    release();
    await draining;
    await ticking;
    expect(acks).toBe(1);
    expect(cleared).toBe(1);
  });

  test("drain gives up after its bound when an item hangs", async () => {
    const h = harness(fakeCtx({ site: { outboxItems: [item({ id: "a" })], ackOutbox: () => new Promise<void>(() => {}) } }));
    const poller = createOutboxPoller({ ctx: h.ctx, web: h.web, emoji: EMOJI, random: () => 0, setTimer: () => 1, clearTimer: () => {} });
    void poller.tick();
    await Bun.sleep(5);
    const started = Date.now();
    await poller.drain(30);
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(h.ctx.log.events.some((e) => e.event === "outbox.drain_timeout")).toBe(true);
  });

  test("drain with nothing in flight returns at once", async () => {
    const h = harness();
    const poller = createOutboxPoller({ ctx: h.ctx, web: h.web, emoji: EMOJI, random: () => 0, setTimer: () => 1, clearTimer: () => {} });
    await poller.drain(1_000);
  });

  test("tick delivers every item and survives a failing fetch", async () => {
    const h = harness(fakeCtx({ site: { outboxItems: [item({ id: "a" }), item({ id: "b" })] } }));
    const poller = createOutboxPoller({ ctx: h.ctx, web: h.web, emoji: EMOJI, random: () => 0, setTimer: () => 0, clearTimer: () => {} });
    await poller.tick();
    expect(h.ctx.site.acked).toEqual(["a", "b"]);

    const broken = fakeSite();
    broken.outbox = async () => {
      throw new Error("down");
    };
    const ctx2 = fakeCtx({ site: broken });
    await createOutboxPoller({ ctx: ctx2, web: h.web, emoji: EMOJI, random: () => 0, setTimer: () => 0, clearTimer: () => {} }).tick();
    expect(ctx2.log.events.some((e) => e.event === "outbox.fetch_failed")).toBe(true);
  });

  test("a delivery that throws is recorded as a retryable failure and the poll goes on", async () => {
    const h = harness(
      fakeCtx({
        site: {
          outboxItems: [item({ id: "a", kind: "ticket-resolved:tk_1", slackId: TICKET_CHANNEL, href: TICKET_TS }), item({ id: "b" })],
          getTicket: async () => {
            throw new SiteError("network", 0);
          },
        },
      }),
    );
    await createOutboxPoller({ ctx: h.ctx, web: h.web, emoji: EMOJI, random: () => 0, setTimer: () => 0, clearTimer: () => {} }).tick();
    expect(h.ctx.site.failed).toEqual([{ id: "a", code: "exception", final: false }]);
    expect(h.ctx.site.acked).toEqual(["b"]);
  });

  test("a post that succeeds is acknowledged with retries and never failed, so it is not posted twice", async () => {
    let ackCalls = 0;
    const h = harness(
      fakeCtx({
        site: {
          outboxItems: [item({ id: "a", kind: "channel-post:ship", slackId: "C0000000099", text: "Shipped" })],
          ackOutbox: async () => {
            ackCalls += 1;
            if (ackCalls < 3) throw new SiteError("network", 0);
          },
        },
      }),
    );
    const poller = createOutboxPoller({ ctx: h.ctx, web: h.web, emoji: EMOJI, random: () => 0, setTimer: () => 0, clearTimer: () => {}, sleep: async () => {} });
    await poller.tick();
    expect(h.app.posts).toHaveLength(1);
    expect(ackCalls).toBe(3);
    expect(h.ctx.site.failed).toEqual([]);
  });

  test("when every ack attempt fails after a successful post, the item is left for the lease, not failed for a resend", async () => {
    let ackCalls = 0;
    const h = harness(
      fakeCtx({
        site: {
          outboxItems: [item({ id: "a" }), item({ id: "b", slackId: "U0000000005" })],
          ackOutbox: async (id: string) => {
            ackCalls += 1;
            if (id === "a") throw new SiteError("upstream", 502);
            h.ctx.site.acked.push(id);
          },
        },
      }),
    );
    const poller = createOutboxPoller({ ctx: h.ctx, web: h.web, emoji: EMOJI, random: () => 0, setTimer: () => 0, clearTimer: () => {}, sleep: async () => {} });
    await poller.tick();
    expect(h.ctx.dms).toHaveLength(2);
    expect(h.ctx.site.failed).toEqual([]);
    expect(h.ctx.site.acked).toEqual(["b"]);
    expect(ackCalls).toBe(4);
    expect(h.ctx.log.events.some((e) => e.event === "outbox.ack_failed")).toBe(true);
  });

  test("a malformed row cannot reject the poll tick", async () => {
    const site = fakeSite();
    site.outbox = async () => [null as never];
    const h = harness(fakeCtx({ site }));
    const poller = createOutboxPoller({ ctx: h.ctx, web: h.web, emoji: EMOJI, random: () => 0, setTimer: () => 0, clearTimer: () => {} });
    await expect(poller.tick()).resolves.toBeUndefined();
  });

  test("the next poll is scheduled after the interval plus jitter, and stop cancels it", () => {
    const delays: number[] = [];
    const cleared: unknown[] = [];
    const h = harness();
    const poller = createOutboxPoller({
      ctx: h.ctx,
      web: h.web,
      emoji: EMOJI,
      random: () => 0.5,
      setTimer: (_fn, ms) => {
        delays.push(ms);
        return "h";
      },
      clearTimer: (handle) => cleared.push(handle),
    });
    poller.start();
    expect(delays).toEqual([POLL_INTERVAL_MS + Math.floor(0.5 * POLL_JITTER_MS)]);
    poller.stop();
    expect(cleared).toEqual(["h"]);
  });
});

describe("orders DM commands", () => {
  test("parses exactly the three phrases", () => {
    expect(parseOrdersCommand("orders on")).toBe("on");
    expect(parseOrdersCommand("  Orders OFF ")).toBe("off");
    expect(parseOrdersCommand("orders status")).toBe("status");
    expect(parseOrdersCommand("orders on please")).toBeNull();
    expect(parseOrdersCommand("orders")).toBeNull();
  });

  test("a fulfiller's change is stored on the site and reported once confirmed", async () => {
    const site = fakeSite({ fulfillers: ["U0000000004"] });
    expect(await ordersReply(site, "U0000000004", "status")).toBe("Order alerts are off.");
    expect(await ordersReply(site, "U0000000004", "on")).toBe("Order alerts are on. Send orders off to stop.");
    expect(site.orderAlertsOn).toEqual(["U0000000004"]);
    expect(await ordersReply(site, "U0000000004", "status")).toBe("Order alerts are on.");
    expect(await ordersReply(site, "U0000000004", "off")).toBe("Order alerts are off.");
    expect(site.orderAlertsOn).toEqual([]);
  });

  test("a person without the fulfiller role is told the alerts are for fulfillers, and nothing changes", async () => {
    const site = fakeSite();
    expect(await ordersReply(site, "U0000000004", "on")).toBe("Order alerts are for fulfillers.");
    expect(await ordersReply(site, "U0000000004", "status")).toBe("Order alerts are for fulfillers.");
    expect(site.orderAlertsOn).toEqual([]);
  });

  test("an unreachable site on a read says so and claims no setting", async () => {
    const site = fakeSite({ fulfillers: ["U0000000004"], fulfillerReadError: new SiteError("network", 0) });
    expect(await ordersReply(site, "U0000000004", "status")).toBe("I could not reach the site to check order alerts, so nothing changed. Try again later.");
  });

  test("a change the site does not confirm is reported as unconfirmed, never as done", async () => {
    const site = fakeSite({ fulfillers: ["U0000000004"], fulfillerWriteError: new SiteError("timeout", 0) });
    expect(await ordersReply(site, "U0000000004", "on")).toBe("I could not confirm that change with the site. Send orders status to see the current setting.");
    expect(site.orderAlertsOn).toEqual([]);
  });

  test("a forbidden answer is not read as 'not a fulfiller'", async () => {
    const site = fakeSite({ fulfillers: ["U0000000004"], fulfillerWriteError: new SiteError("forbidden", 403) });
    expect(await ordersReply(site, "U0000000004", "on")).toBe("I could not confirm that change with the site. Send orders status to see the current setting.");
  });
});

describe("direct-message words", () => {
  const dm = (text: string, user = "U0000000004") => ({ channel: "D0000000001", channel_type: "im", user, text });

  test("other direct messages are not the notices module's", async () => {
    const h = harness();
    expect(await dmReply(h.ctx, dm("hello there"))).toBeNull();
  });

  test("orders words reach the site and the reply is the orders reply", async () => {
    const ctx = fakeCtx({ site: { fulfillers: ["U0000000004"] } });
    expect<string | null>(await dmReply(ctx, dm("orders on"))).toBe("Order alerts are on. Send orders off to stop.");
    expect(ctx.site.orderAlertsOn).toEqual(["U0000000004"]);
  });
});

describe("notice text from the site is escaped", () => {
  test("a notice cannot ping the channel, hide a link or show a non-https link", () => {
    const text = composeText("<!channel> see <https://evil.test|click> evil.com", "http://plain.test/x", "https://site.test");
    expect<string>(text).toBe("&lt;!channel&gt; see &lt;https://evil.test|click&gt; evil.com");
    expect<string>(composeText("hello", "javascript:alert(1)", "https://site.test")).toBe("hello");
  });
});

describe("a helper's dashboard reply", () => {
  const reply = (text: string) => item({ kind: "ticket-reply:tk_1", slackId: "C0000000009", href: "1700.5", text });

  test("is posted with a mention of its author", async () => {
    const h = harness();
    await deliverItem(reply("[by:U0000000005] Try <this>."), h.deps);
    expect(h.app.posts[0]?.text).toBe("<@U0000000005>: Try &lt;this&gt;.");
  });

  test("is posted whole when it is as long as the site accepts", async () => {
    const h = harness();
    const body = `${"a".repeat(3990)} the end.`;
    await deliverItem(reply(`[by:U0000000005] ${body}`), h.deps);
    expect(h.app.posts[0]?.text).toBe(`<@U0000000005>: ${body}`);
    await deliverItem(reply(body), h.deps);
    expect(h.app.posts[1]?.text).toBe(body);
  });

  test("says a helper when the author has no Slack id", async () => {
    const h = harness();
    await deliverItem(reply("[by:helper] Try this."), h.deps);
    expect(h.app.posts[0]?.text).toBe("A helper: Try this.");
  });
});
