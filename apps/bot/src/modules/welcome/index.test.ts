import { describe, expect, test } from "bun:test";
import { HELP_CHANNEL, MEMBER_ID, fakeApp, fakeCtx, fakeLog } from "../_testkit";
import welcomeModule, { createWelcome, type WelcomeDeps } from "./index";
import { WELCOME_RETRY_AFTER_FAILURE_MS, WELCOME_SETTLE_MS, WELCOMES_PER_MINUTE } from "./rules";

const WELCOME_CHANNEL = "C0000000WEL";
const DAY = 24 * 60 * 60 * 1000;

type Post = { channel: string; text: string; threadTs?: string };

type Harness = {
  deps: WelcomeDeps;
  posts: Post[];
  sleeps: number[];
  lookups: string[];
  log: ReturnType<typeof fakeLog>;
  clock: { now: number };
  setPostOk(ok: boolean): void;
  setBot(id: string, bot: boolean): void;
  setLookupFails(fails: boolean): void;
};

function harness(): Harness {
  const posts: Post[] = [];
  const sleeps: number[] = [];
  const lookups: string[] = [];
  const bots = new Set<string>();
  const clock = { now: Date.parse("2026-12-07T10:00:00.000Z") };
  let postOk = true;
  let lookupFails = false;
  const log = fakeLog();
  const deps: WelcomeDeps = {
    channelId: WELCOME_CHANNEL,
    helpChannelId: HELP_CHANNEL,
    pingSlackId: "",
    random: () => 0,
    web: {
      async userInfo(id) {
        lookups.push(id);
        if (lookupFails) return { ok: false, code: "ratelimited", final: false };
        return { ok: true, value: { bot: bots.has(id), name: "Ada" } };
      },
    },
    say: async (args) => {
      posts.push({ channel: args.channel, text: String(args.text), ...(args.threadTs ? { threadTs: args.threadTs } : {}) });
      return postOk ? { ts: `1700.${posts.length}` } : null;
    },
    log,
    now: () => clock.now,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  };
  return {
    deps,
    posts,
    sleeps,
    lookups,
    log,
    clock,
    setPostOk: (ok) => {
      postOk = ok;
    },
    setBot: (id, bot) => {
      if (bot) bots.add(id);
    },
    setLookupFails: (fails) => {
      lookupFails = fails;
    },
  };
}

const join = (user: string, channel = WELCOME_CHANNEL) => ({ type: "member_joined_channel", user, channel });

describe("registration", () => {
  test("with welcome off, no join handler is registered", () => {
    const app = fakeApp();
    welcomeModule.register(app, fakeCtx({ config: { welcomeEnabled: false } }));
    expect(app.events.has("member_joined_channel")).toBe(false);
  });

  test("with welcome on, the registered handler ignores joins to other channels without waiting", async () => {
    const app = fakeApp();
    const ctx = fakeCtx({ config: { welcomeEnabled: true, welcomeChannelId: WELCOME_CHANNEL } });
    welcomeModule.register(app, ctx);
    const handler = app.events.get("member_joined_channel");
    if (!handler) throw new Error("no member_joined_channel handler registered");
    await handler({ event: join(MEMBER_ID, HELP_CHANNEL) });
    expect(ctx.says).toEqual([]);
  });
});

describe("public welcome", () => {
  test("a person joining the welcome channel is greeted by mention in that channel after the 10 second settle", async () => {
    const h = harness();
    const welcome = createWelcome(h.deps);
    await welcome.onJoin(join(MEMBER_ID));
    expect(h.sleeps).toEqual([WELCOME_SETTLE_MS]);
    expect(h.posts).toHaveLength(1);
    expect(h.posts[0]?.channel).toBe(WELCOME_CHANNEL);
    expect(h.posts[0]?.threadTs).toBeUndefined();
    expect(h.posts[0]?.text).toContain(`<@${MEMBER_ID}>`);
    expect(h.posts[0]?.text).toContain(`<#${HELP_CHANNEL}>`);
  });

  test("with a staff member set, they are pinged in the greeting's thread", async () => {
    const h = harness();
    const welcome = createWelcome({ ...h.deps, pingSlackId: "U0000000STF" });
    await welcome.onJoin(join(MEMBER_ID));
    expect(h.posts).toHaveLength(2);
    expect(h.posts[1]).toMatchObject({ channel: WELCOME_CHANNEL, threadTs: "1700.1" });
    expect(h.posts[1]?.text).toContain("<@U0000000STF>");
  });

  test("joins to other channels, and events with no user, do nothing at all", async () => {
    const h = harness();
    const welcome = createWelcome(h.deps);
    await welcome.onJoin(join(MEMBER_ID, HELP_CHANNEL));
    await welcome.onJoin({ channel: WELCOME_CHANNEL });
    expect(h.posts).toEqual([]);
    expect(h.lookups).toEqual([]);
  });

  test("two joins by the same person before the settle ends make one welcome", async () => {
    const h = harness();
    const welcome = createWelcome(h.deps);
    await Promise.all([welcome.onJoin(join(MEMBER_ID)), welcome.onJoin(join(MEMBER_ID))]);
    expect(h.posts).toHaveLength(1);
  });

  test("a person is welcomed once per process, even when they join again later", async () => {
    const h = harness();
    const welcome = createWelcome(h.deps);
    await welcome.onJoin(join(MEMBER_ID));
    h.clock.now += 30 * DAY;
    await welcome.onJoin(join(MEMBER_ID));
    expect(h.posts).toHaveLength(1);
  });

  test("bot and workspace app accounts are skipped, and not looked at again", async () => {
    const h = harness();
    h.setBot("U0000000BOT", true);
    const welcome = createWelcome(h.deps);
    await welcome.onJoin(join("U0000000BOT"));
    await welcome.onJoin(join("U0000000BOT"));
    expect(h.posts).toEqual([]);
    expect(h.lookups).toEqual(["U0000000BOT"]);
  });

  test("when the profile cannot be read nobody is welcomed, and the person is not retried for 7 days", async () => {
    const h = harness();
    h.setLookupFails(true);
    const welcome = createWelcome(h.deps);
    await welcome.onJoin(join(MEMBER_ID));
    h.setLookupFails(false);
    await welcome.onJoin(join(MEMBER_ID));
    expect(h.posts).toEqual([]);
    h.clock.now += WELCOME_RETRY_AFTER_FAILURE_MS;
    await welcome.onJoin(join(MEMBER_ID));
    expect(h.posts).toHaveLength(1);
  });

  test("a greeting that cannot be posted is logged, not retried for 7 days, and pings nobody", async () => {
    const h = harness();
    h.setPostOk(false);
    const welcome = createWelcome({ ...h.deps, pingSlackId: "U0000000STF" });
    await welcome.onJoin(join(MEMBER_ID));
    await welcome.onJoin(join(MEMBER_ID));
    expect(h.posts).toHaveLength(1);
    expect(h.log.events).toEqual([{ level: "warn", event: "welcome.post_failed", fields: undefined }]);
    h.clock.now += WELCOME_RETRY_AFTER_FAILURE_MS;
    h.setPostOk(true);
    await welcome.onJoin(join(MEMBER_ID));
    expect(h.posts).toHaveLength(3);
  });

  test("no more than 20 welcomes a minute; a person refused by the cap can be welcomed on a later join", async () => {
    const h = harness();
    const welcome = createWelcome(h.deps);
    for (let i = 0; i < WELCOMES_PER_MINUTE + 1; i += 1) await welcome.onJoin(join(`U00000${String(i).padStart(4, "0")}`));
    expect(h.posts).toHaveLength(WELCOMES_PER_MINUTE);
    expect(h.log.events.some((e) => e.event === "welcome.rate_limited")).toBe(true);
    h.clock.now += 60_000;
    await welcome.onJoin(join(`U00000${String(WELCOMES_PER_MINUTE).padStart(4, "0")}`));
    expect(h.posts).toHaveLength(WELCOMES_PER_MINUTE + 1);
  });

  test("an error in the lookup or the post is logged and never escapes", async () => {
    const h = harness();
    const broken: WelcomeDeps = { ...h.deps, say: async () => { throw new Error("boom"); } };
    const welcome = createWelcome(broken);
    await expect(welcome.onJoin(join(MEMBER_ID))).resolves.toBeUndefined();
    expect(h.log.events).toEqual([{ level: "warn", event: "welcome.failed", fields: { errorName: "Error" } }]);
  });
});
