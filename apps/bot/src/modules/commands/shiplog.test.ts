import { describe, expect, test } from "bun:test";
import { fakeLog } from "../_testkit";
import { createShipLog, shipLogLine, SHIP_LOG_BACKOFF_MS, SHIP_LOG_MAX, type ShipLogWeb } from "./shiplog";

const AT = new Date("2026-12-07T10:00:00.000Z");
const LOG_CHANNEL = "C0000000LOG";

type Web = ShipLogWeb & { posts: { channel: string; text: string }[]; joins: string[] };

// A fake SlackWeb for the log: records posts and joins, and can be told to refuse them.
function fakeWeb(opts: { refusePost?: boolean; refuseJoin?: boolean; userOk?: boolean; name?: string } = {}): Web {
  const web: Web = {
    posts: [],
    joins: [],
    async say(args) {
      if (opts.refusePost) return null;
      web.posts.push({ channel: args.channel, text: args.text });
      return { ts: "1700000000.000001" };
    },
    async join(channel) {
      web.joins.push(channel);
      return opts.refuseJoin ? { ok: false, code: "channel_not_found", final: true } : { ok: true, value: null };
    },
    async userInfo() {
      return opts.userOk === false ? { ok: false, code: "user_not_found", final: true } : { ok: true, value: { bot: false, name: opts.name ?? "Ada" } };
    },
  };
  return web;
}

describe("shipLogLine", () => {
  test("names the person and the time in one short line, with no message text", () => {
    expect<string>(shipLogLine("Ada", AT)).toBe("Ship announced by Ada at 2026-12-07 10:00 UTC.");
  });

  test("with no usable name the line still has the time", () => {
    expect<string>(shipLogLine("   ", AT)).toBe("Ship announced at 2026-12-07 10:00 UTC.");
  });

  test("a name made of characters that escape to many characters still keeps the line at most 200 characters", () => {
    const line = shipLogLine("&".repeat(100), AT);
    expect(line.length).toBeLessThanOrEqual(SHIP_LOG_MAX);
    expect(line).toContain("Ship announced");
    expect(line).toContain("2026-12-07 10:00 UTC");
  });

  test("a name cannot ping the channel or hide a link", () => {
    const line = shipLogLine("@channel <https://evil.example/x|here>", AT);
    expect(line).not.toContain("<https://");
    expect(line).not.toContain("@channel");
    expect(line).toContain("&lt;");
  });

  test("a very long name is cut, never the time", () => {
    const line = shipLogLine("n".repeat(500), AT);
    expect(line.length).toBeLessThanOrEqual(SHIP_LOG_MAX);
    expect(line.endsWith("2026-12-07 10:00 UTC.")).toBe(true);
  });
});

describe("createShipLog", () => {
  test("posts one line to the log channel for a ship, named from the Slack profile", async () => {
    const web = fakeWeb({ name: "Ada Lovelace" });
    const log = createShipLog({ channelId: LOG_CHANNEL, web, log: fakeLog(), now: () => AT.getTime() });
    await log.record("U0000000001", AT);
    expect(web.posts).toEqual([{ channel: LOG_CHANNEL, text: "Ship announced by Ada Lovelace at 2026-12-07 10:00 UTC." }]);
  });

  test("with no log channel configured nothing is looked up or posted", async () => {
    const web = fakeWeb();
    const log = createShipLog({ channelId: "", web, log: fakeLog(), now: () => AT.getTime() });
    await log.join();
    await log.record("U0000000001", AT);
    expect(web.posts).toEqual([]);
    expect(web.joins).toEqual([]);
  });

  test("the bot joins the log channel once at startup", async () => {
    const web = fakeWeb();
    await createShipLog({ channelId: LOG_CHANNEL, web, log: fakeLog(), now: () => AT.getTime() }).join();
    expect(web.joins).toEqual([LOG_CHANNEL]);
  });

  test("a refused post is logged, and nothing is tried again for 15 minutes", async () => {
    const web = fakeWeb({ refusePost: true });
    const log = fakeLog();
    let now = AT.getTime();
    let attempts = 0;
    const counting: ShipLogWeb = { ...web, say: async (args) => { attempts += 1; return web.say(args); } };
    const shipLog = createShipLog({ channelId: LOG_CHANNEL, web: counting, log, now: () => now });
    await shipLog.record("U0000000001", AT);
    now += SHIP_LOG_BACKOFF_MS - 1;
    await shipLog.record("U0000000001", AT);
    expect(attempts).toBe(1);
    expect(log.events.map((e) => e.event)).toEqual(["ship_log.post_failed"]);
  });

  test("after a failure the same logger waits out the backoff, then posts again", async () => {
    const web = fakeWeb();
    let refuse = true;
    const flaky: ShipLogWeb = { ...web, say: async (args) => (refuse ? null : web.say(args)) };
    let now = AT.getTime();
    const shipLog = createShipLog({ channelId: LOG_CHANNEL, web: flaky, log: fakeLog(), now: () => now });
    await shipLog.record("U0000000001", AT);
    refuse = false;
    now += SHIP_LOG_BACKOFF_MS - 1;
    await shipLog.record("U0000000001", AT);
    expect(web.posts).toHaveLength(0);
    now += 1;
    await shipLog.record("U0000000001", AT);
    expect(web.posts).toHaveLength(1);
  });

  test("a failed join is logged only: a private channel cannot be joined, and posting still goes ahead once the bot is invited", async () => {
    const web = fakeWeb({ refuseJoin: true });
    const log = fakeLog();
    const shipLog = createShipLog({ channelId: LOG_CHANNEL, web, log, now: () => AT.getTime() });
    await shipLog.join();
    await shipLog.record("U0000000001", AT);
    expect(log.events.map((e) => e.event)).toEqual(["ship_log.join_failed"]);
    expect(web.posts).toHaveLength(1);
  });

  test("a failed name lookup still posts the line, without a name", async () => {
    const web = fakeWeb({ userOk: false });
    await createShipLog({ channelId: LOG_CHANNEL, web, log: fakeLog(), now: () => AT.getTime() }).record("U0000000001", AT);
    expect(web.posts[0]?.text).toBe("Ship announced at 2026-12-07 10:00 UTC.");
  });

  test("a thrown error never escapes record or join", async () => {
    const web: ShipLogWeb = { ...fakeWeb(), say: async () => { throw new Error("boom"); }, join: async () => { throw new Error("boom"); } };
    const log = fakeLog();
    const shipLog = createShipLog({ channelId: LOG_CHANNEL, web, log, now: () => AT.getTime() });
    await expect(shipLog.join()).resolves.toBeUndefined();
    await expect(shipLog.record("U0000000001", AT)).resolves.toBeUndefined();
    expect(log.events.every((e) => e.level === "warn")).toBe(true);
  });
});
