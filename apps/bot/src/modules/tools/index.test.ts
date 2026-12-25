import { describe, expect, test } from "bun:test";
import { MEMBER_ID, fakeApp, fakeCtx, job } from "../_testkit";
import { SiteError } from "../../types";
import tools from "./index";

async function run(name: string, text: string, ctx = fakeCtx()): Promise<{ text: string; response_type?: string }[]> {
  const app = fakeApp();
  await tools.register(app, ctx);
  const handler = app.commands.get(name);
  if (!handler) throw new Error(`no handler for ${name}`);
  const sent: { text: string; response_type?: string }[] = [];
  await handler({ ack: async () => undefined, command: { text, user_id: MEMBER_ID, channel_id: "C0000000003" }, respond: async (message: { text: string; response_type?: string }) => { sent.push(message); } });
  return sent;
}

describe("tools replies go through the slash reply and are escaped", () => {
  test("a usage line with angle brackets shows as typed, privately", async () => {
    const sent = await run("/loadout-remind", "");
    expect(sent).toEqual([{ text: "Use: /loadout-remind &lt;time&gt; &lt;text&gt;, for example /loadout-remind 10min stretch", response_type: "ephemeral" }]);
  });

  test("a reminder confirmation is escaped and ephemeral", async () => {
    const sent = await run("/loadout-remind", "10min stretch");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.response_type).toBe("ephemeral");
    expect(sent[0]?.text).toBe("Got it. I will DM you in 10min.");
  });

  test("a countdown error is ephemeral", async () => {
    const sent = await run("/loadout-countdown", "");
    expect(sent[0]?.response_type).toBe("ephemeral");
    expect(sent[0]?.text).toContain("&lt;time&gt;");
  });
});

// Reminders, countdowns and polls share one limit of 10 uses a minute per person, like the other /loadout-* commands. A poll is a
// public post with reactions, so without it one person could flood a channel.
describe("tools commands are rate limited per person", () => {
  test("the eleventh tools command in a minute is refused, whichever command it is, and another person is not affected", async () => {
    const app = fakeApp();
    await tools.register(app, fakeCtx());
    const call = async (name: string, user = MEMBER_ID) => {
      const sent: { text: string }[] = [];
      await app.commands.get(name)!({ ack: async () => undefined, command: { text: "", user_id: user, channel_id: "C0000000003" }, respond: async (m: { text: string }) => { sent.push(m); } });
      return sent[0]?.text ?? "";
    };
    for (let i = 0; i < 4; i += 1) expect(await call("/loadout-remind")).toContain("Use:");
    for (let i = 0; i < 3; i += 1) expect(await call("/loadout-countdown")).toContain("&lt;time&gt;");
    for (let i = 0; i < 3; i += 1) expect(await call("/loadout-poll")).not.toContain("Too many");
    expect(await call("/loadout-poll")).toBe("Too many commands in a minute. Wait a moment and try again.");
    expect(await call("/loadout-remind")).toBe("Too many commands in a minute. Wait a moment and try again.");
    expect(await call("/loadout-remind", "U0000000099")).toContain("Use:");
  });
});

describe("reminder times", () => {
  test("a time written with a space is read whole", async () => {
    const ctx = fakeCtx();
    const sent = await run("/loadout-remind", "1h 30min stretch", ctx);
    expect(sent[0]?.text).toBe("Got it. I will DM you in 1h 30min.");
    expect(ctx.site.jobs[0]?.payload).toEqual({ text: "stretch" });
    expect(ctx.site.jobs[0]?.runAt).toBe("2026-11-18T13:30:00.000Z");
  });

  test("a time out of range over two words is refused, not cut to the first word", async () => {
    const sent = await run("/loadout-remind", "24h 30min stretch");
    expect(sent[0]?.text).toBe("The longest time is 24 hours.");
  });

  test("Slack's escaped characters are kept once in the reminder", async () => {
    const ctx = fakeCtx();
    await run("/loadout-remind", "10min call R&amp;D &lt;3", ctx);
    expect(ctx.site.jobs[0]?.payload).toEqual({ text: "call R&D <3" });
  });
});

describe("timed polls", () => {
  test("a poll's question and options are shown once escaped, with a mention as a name", async () => {
    const ctx = fakeCtx();
    await run("/loadout-poll", "R&amp;D or <@U0000000009|ada>?; Yes &amp; no, No", ctx);
    expect(ctx.says[0]?.text).toBe("Poll: R&amp;D or @ada?\n1. Yes &amp; no\n2. No\nReact with the number you pick.");
  });

  test("a person with 5 timed polls open is told before anything is posted", async () => {
    const ctx = fakeCtx();
    ctx.site.jobs = Array.from({ length: 5 }, (_, i) => job({ id: `p${i}`, kind: "poll" }));
    const sent = await run("/loadout-poll", "Pizza?; Yes, No, 10min", ctx);
    expect(ctx.says).toHaveLength(0);
    expect(sent[0]?.text).toContain("5 timed polls");
  });

  test("an untimed poll is not held to the timed poll limit", async () => {
    const ctx = fakeCtx();
    ctx.site.jobs = Array.from({ length: 5 }, (_, i) => job({ id: `p${i}`, kind: "poll" }));
    await run("/loadout-poll", "Pizza?; Yes, No", ctx);
    expect(ctx.says).toHaveLength(1);
  });

  test("a timed poll too long for the site's job is refused before it is posted", async () => {
    const ctx = fakeCtx();
    const options = Array.from({ length: 9 }, () => '"'.repeat(100)).join(", ");
    const sent = await run("/loadout-poll", `${'"'.repeat(200)}; ${options}, 10min`, ctx);
    expect(ctx.says).toHaveLength(0);
    expect(sent[0]?.text).toContain("too long");
  });

  test("when the close cannot be stored, the person is told privately", async () => {
    const ctx = fakeCtx();
    ctx.site.createJob = async () => {
      throw new SiteError("too_many_jobs", 409);
    };
    const sent = await run("/loadout-poll", "Pizza?; Yes, No, 10min", ctx);
    expect(ctx.says).toHaveLength(1);
    expect(sent).toEqual([{ text: "The poll is posted, but I could not set it to close, so it will not close by itself.", response_type: "ephemeral" }]);
  });
});

describe("closing a poll", () => {
  // Without full, Slack may return only some of the people in a reaction's user list, and the count is taken from that list.
  test("asks Slack for every voter", async () => {
    const app = fakeApp();
    const asked: unknown[] = [];
    (app.client as unknown as { reactions: { get(args: unknown): Promise<unknown> } }).reactions.get = async (args) => {
      asked.push(args);
      return { ok: true, message: { reactions: [] } };
    };
    const ctx = fakeCtx();
    const payload = { question: "Pizza?", options: ["Yes", "No"], channelId: "C0000000003", messageTs: "1700000000.000100" };
    ctx.site.jobs = [job({ id: "p1", kind: "poll", runAt: "2000-01-01T00:00:00.000Z", payload })];
    await tools.register(app, ctx);
    await Bun.sleep(20);
    expect(asked).toEqual([{ channel: "C0000000003", timestamp: "1700000000.000100", full: true }]);
    expect(ctx.says[0]?.text).toContain("Poll closed: Pizza?");
  });
});
