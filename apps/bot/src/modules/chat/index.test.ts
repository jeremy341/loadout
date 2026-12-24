import { describe, expect, test } from "bun:test";
import { createFakeFilter, createFakeModelGate, type FakeModelGate } from "../../contracts/fakes";
import type { ModelRequest } from "../../contracts/model";
import type { Config } from "../../types";
import { BOT_USER_ID, CHANNEL, MEMBER_ID, fakeApp, fakeCtx } from "../_testkit";
import { BLOCKED_REPLY, createChatModule } from "./index";

const OTHER = "U0000000005";

type Timer = { fn: () => void; ms: number; cancelled: boolean };

function manualTimers() {
  const timers: Timer[] = [];
  return {
    timers,
    scheduler: {
      setTimer: (fn: () => void, ms: number) => {
        const timer = { fn, ms, cancelled: false };
        timers.push(timer);
        return timer;
      },
      clearTimer: (handle: unknown) => {
        (handle as Timer).cancelled = true;
      },
    },
    fire() {
      for (const timer of timers.splice(0)) if (!timer.cancelled) timer.fn();
    },
  };
}

const settle = async () => {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

type Lanes = Partial<Record<ModelRequest["lane"], string>>;

async function setup(opts: { config?: Partial<Config>; lanes?: Lanes; random?: number; block?: boolean; fetch?: typeof fetch } = {}) {
  const app = fakeApp();
  const lanes: Lanes = { chat: "nice, love that", chime: "NO", memory: "- Building a synth in Rust", ...opts.lanes };
  const ai: FakeModelGate = createFakeModelGate({ reply: (request) => lanes[request.lane] ?? "" });
  const ctx = fakeCtx({ ai, config: { chatEnabled: true, memoryLearningEnabled: true, ...opts.config } });
  const clock = manualTimers();
  const filter = createFakeFilter(() => (opts.block ? "money" : null));
  await createChatModule({ filter, random: () => opts.random ?? 0.3, timers: clock.scheduler, ...(opts.fetch ? { fetch: opts.fetch } : {}) }).register(app, ctx);
  const handler = app.events.get("message");
  const send = async (event: Record<string, unknown>) => {
    await handler?.({ event: { channel: CHANNEL, user: MEMBER_ID, ts: `1700000000.${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`, ...event } });
  };
  const run = async () => {
    clock.fire();
    await settle();
  };
  const lanesCalled = () => ai.calls.map((call) => call.lane);
  return { app, ctx, ai, clock, send, run, lanesCalled, handler };
}

describe("the chat module", () => {
  test("registers nothing when chat is off", async () => {
    const app = fakeApp();
    await createChatModule().register(app, fakeCtx({ config: { chatEnabled: false } }));
    expect(app.events.has("message")).toBe(false);
  });

  test("answers its name in a thread, then learns from the speaker's message", async () => {
    const s = await setup();
    await s.send({ text: "hannes, I'm building a synth in Rust", ts: "1700000000.000100" });
    await s.run();
    expect(s.lanesCalled()).toEqual(["chat", "memory"]);
    expect(s.ctx.says).toEqual([{ channel: CHANNEL, text: "nice, love that", threadTs: "1700000000.000100" }]);
    const remembered = s.ctx.site.calls.filter((call) => call.method === "rememberFacts");
    expect(remembered).toEqual([{ method: "rememberFacts", args: [MEMBER_ID, [{ text: "Building a synth in Rust", sourceTs: "1700000000.000100" }]] }]);
  });

  test("a fast exchange gets one reply, and the model never sees a Slack id or a profile name", async () => {
    const s = await setup();
    s.app.history = [{ ts: "1699999999.000001", user: OTHER, text: `<@${MEMBER_ID}> Ada, are you here?` }];
    await s.send({ text: "hannes?" });
    await s.send({ text: "hannes, what do you think of Ada's idea?" });
    await s.run();
    const chats = s.ai.calls.filter((call) => call.lane === "chat");
    expect(chats).toHaveLength(1);
    const sent = `${chats[0]!.system}\n${chats[0]!.prompt}`;
    expect(sent).toContain("Person 1");
    expect(sent).not.toContain(MEMBER_ID);
    expect(sent).not.toContain(OTHER);
    expect(sent).not.toContain("Ada");
  });

  test("in a long thread the model sees the latest messages, not the first ones", async () => {
    const s = await setup();
    const parent = "1700000000.000000";
    const thread = Array.from({ length: 60 }, (_, i) => ({ ts: `${1700000000 + i}.000000`, thread_ts: parent, user: OTHER, text: `message number ${i};` }));
    // Slack answers a page of replies from the start of the thread, so a short page of a long thread holds only its oldest messages.
    (s.app.client as { conversations: Record<string, unknown> }).conversations.replies = async (args: { limit: number }) => ({ ok: true, messages: thread.slice(0, args.limit) });
    await s.send({ text: "hannes, what do you think?", ts: "1700000060.000000", thread_ts: parent });
    await s.run();
    const prompt = s.ai.calls.find((call) => call.lane === "chat")!.prompt;
    const seen = [...prompt.matchAll(/message number (\d+);/g)].map((match) => Number(match[1]));
    expect(seen).toEqual(Array.from({ length: 12 }, (_, i) => 48 + i));
  });

  test("joins in only when the model sees a good opening and the odds allow, then waits out the cooldown", async () => {
    const no = await setup();
    await no.send({ text: "just shipped my synth!" });
    await no.run();
    expect(no.lanesCalled()).toEqual(["chime"]);
    expect(no.ctx.says).toHaveLength(0);

    const unlucky = await setup({ lanes: { chime: "YES" }, random: 0.9 });
    await unlucky.send({ text: "just shipped my synth!" });
    await unlucky.run();
    expect(unlucky.ctx.says).toHaveLength(0);

    const yes = await setup({ lanes: { chime: "YES" }, random: 0.3 });
    await yes.send({ text: "just shipped my synth!" });
    await yes.run();
    expect(yes.lanesCalled()).toEqual(["chime", "chat", "memory"]);
    expect(yes.ctx.says).toHaveLength(1);
    await yes.send({ text: "and it has a filter too" });
    await yes.run();
    expect(yes.lanesCalled()).toEqual(["chime", "chat", "memory"]);
  });

  test("a reply the filter refuses gets one neutral line when asked, and nothing when joining in", async () => {
    const asked = await setup({ block: true });
    await asked.send({ text: "hannes how much Ore do I get?" });
    await asked.run();
    expect(asked.ctx.says.map((say) => say.text)).toEqual([BLOCKED_REPLY]);
    expect(asked.lanesCalled()).toEqual(["chat", "memory"]);

    const joined = await setup({ block: true, lanes: { chime: "YES" } });
    await joined.send({ text: "what a day" });
    await joined.run();
    expect(joined.ctx.says).toHaveLength(0);
  });

  test("a reply that names a labelled person is not posted", async () => {
    const s = await setup({ lanes: { chat: "Person 1 is right!" } });
    await s.send({ text: "hannes?" });
    await s.run();
    expect(s.ctx.says.map((say) => say.text)).toEqual([BLOCKED_REPLY]);
  });

  test("<NAME>STOP mutes a thread until it is @-mentioned, and <NAME>START undoes it", async () => {
    const s = await setup();
    const thread = { thread_ts: "1700000000.000001" };
    await s.send({ text: "HANNESSTOP", ...thread });
    expect(s.app.reactionsAdded.map((r) => r.name)).toEqual(["zipper_mouth_face"]);
    await s.send({ text: "hannes?", ...thread });
    await s.run();
    expect(s.ctx.says).toHaveLength(0);
    await s.send({ text: `<@${BOT_USER_ID}> now?`, ...thread });
    await s.run();
    expect(s.ctx.says).toHaveLength(1);
  });

  test("a direct message is answered outside a thread, and learning can be switched off", async () => {
    const s = await setup({ config: { memoryLearningEnabled: false } });
    await s.send({ channel: "D0000000001", channel_type: "im", text: "hi there", ts: "1700000000.000200" });
    await s.run();
    expect(s.ctx.says).toEqual([{ channel: "D0000000001", text: "nice, love that" }]);
    expect(s.lanesCalled()).toEqual(["chat"]);
    expect(s.ctx.site.calls.some((call) => call.method === "memory" || call.method === "rememberFacts")).toBe(false);
  });

  test("with the search key, a direct message that needs current facts gets web results in the reply prompt", async () => {
    const asked: { url: string; key: string | null }[] = [];
    const fetcher = (async (input: string | URL, init?: RequestInit) => {
      asked.push({ url: String(input), key: new Headers(init?.headers).get("X-Subscription-Token") });
      return new Response(JSON.stringify({ web: { results: [{ title: "Bun 9 released", description: "<b>Bun</b> 9 is out", url: "https://bun.sh/blog" }] } }));
    }) as unknown as typeof fetch;
    const s = await setup({ config: { braveSearchKey: "key-1" }, lanes: { search: "latest bun version" }, fetch: fetcher });
    await s.send({ channel: "D0000000001", channel_type: "im", text: "hannes what's the newest bun?", ts: "1700000000.000500" });
    await s.run();
    expect(s.lanesCalled().slice(0, 2)).toEqual(["search", "chat"]);
    expect(asked).toEqual([{ url: expect.stringContaining("q=latest%20bun%20version"), key: "key-1" }]);
    expect(asked[0]?.url).toContain("safesearch=strict");
    const chat = s.ai.calls.find((call) => call.lane === "chat");
    expect(chat?.prompt).toContain("Bun 9 released: Bun 9 is out");
  });

  test("no search without the key, in a channel, or when the model says NONE", async () => {
    let fetched = 0;
    const fetcher = (async () => { fetched += 1; return new Response("{}"); }) as unknown as typeof fetch;
    const none = await setup({ config: { braveSearchKey: "key-1" }, lanes: { search: "NONE" }, fetch: fetcher });
    await none.send({ channel: "D0000000001", channel_type: "im", text: "hi", ts: "1700000000.000501" });
    await none.run();
    const nokey = await setup({ fetch: fetcher });
    await nokey.send({ channel: "D0000000001", channel_type: "im", text: "hi", ts: "1700000000.000502" });
    await nokey.run();
    const channel = await setup({ config: { braveSearchKey: "key-1" }, lanes: { search: "bun" }, fetch: fetcher });
    await channel.send({ text: "hannes newest bun?", ts: "1700000000.000503" });
    await channel.run();
    expect(fetched).toBe(0);
    expect(nokey.lanesCalled()).not.toContain("search");
    expect(channel.lanesCalled()).not.toContain("search");
  });

  test("now and then it notes how the speaker writes, keeping only listed words", async () => {
    const s = await setup({ random: 0.1, lanes: { memory: "Chatty, blunt, a genius" } });
    await s.send({ text: "hannes, I'm building a synth in Rust", ts: "1700000000.000400" });
    await s.run();
    expect(s.lanesCalled()).toEqual(["chat", "memory", "memory"]);
    const traits = s.ctx.site.calls.filter((call) => call.method === "rememberTraits");
    expect(traits).toEqual([{ method: "rememberTraits", args: [MEMBER_ID, ["chatty", "blunt"], "1700000000.000400"] }]);
  });

  test("a reply may carry one listed emoji reaction, and a reaction alone posts no text", async () => {
    const both = await setup({ lanes: { chat: "REACT: tada\nlet's go" } });
    await both.send({ text: "hannes, I shipped it", ts: "1700000000.000300" });
    await both.run();
    expect(both.app.reactionsAdded).toEqual([expect.objectContaining({ channel: CHANNEL, timestamp: "1700000000.000300", name: "tada" })]);
    expect(both.ctx.says.map((say) => say.text)).toEqual(["let's go"]);

    const only = await setup({ lanes: { chat: "REACT: :fire:" } });
    await only.send({ text: "hannes look at this", ts: "1700000000.000301" });
    await only.run();
    expect(only.app.reactionsAdded.map((r) => r.name)).toEqual(["fire"]);
    expect(only.ctx.says).toEqual([]);
  });

  test("an emoji that is not on the list is never sent, and the REACT line never reaches the channel", async () => {
    const s = await setup({ lanes: { chat: "REACT: eggplant\nnice" } });
    await s.send({ text: "hannes hi", ts: "1700000000.000302" });
    await s.run();
    expect(s.app.reactionsAdded).toEqual([]);
    expect(s.ctx.says.map((say) => say.text)).toEqual(["nice"]);
  });

  test("stays quiet without a model key", async () => {
    const app = fakeApp();
    const ctx = fakeCtx({ ai: createFakeModelGate({ enabled: false }), config: { chatEnabled: true } });
    const clock = manualTimers();
    await createChatModule({ timers: clock.scheduler }).register(app, ctx);
    await app.events.get("message")?.({ event: { channel: CHANNEL, user: MEMBER_ID, ts: "1.1", text: "hannes?" } });
    expect(clock.timers).toHaveLength(0);
  });
});

describe("questions the public Docs cover", () => {
  const covered = { text: "Ore is earned by shipping.", links: ["/docs/ore"] };

  test("an @-mention or a direct message is answered through the Docs path, with no conversation call", async () => {
    for (const event of [{ text: `<@${BOT_USER_ID}> how do I earn Ore?` }, { text: "how do I earn Ore?", channel: "D0000000001", channel_type: "im" }]) {
      const s = await setup();
      const asked: [string, string | undefined][] = [];
      s.ctx.answer = async (question, asker) => {
        asked.push([question, asker?.lane]);
        return covered;
      };
      await s.send(event);
      await s.run();
      expect(asked).toEqual([["how do I earn Ore?", "ask"]]);
      expect(s.lanesCalled()).toEqual([]);
      expect(String(s.ctx.says[0]?.text)).toContain("Ore is earned by shipping.");
      expect(String(s.ctx.says[0]?.text)).toContain("/docs/ore");
    }
  });

  test("not covered, unavailable or only named: the ordinary reply follows", async () => {
    const answers = [null, { unavailable: true } as const, { text: "That detail is not published yet.", links: [], notice: true as const }];
    for (const answer of answers) {
      const s = await setup();
      s.ctx.answer = async () => answer;
      await s.send({ text: `<@${BOT_USER_ID}> how do I earn Ore?` });
      await s.run();
      expect(s.ctx.says[0]?.text).toBe("nice, love that");
    }
    const named = await setup();
    let asks = 0;
    named.ctx.answer = async () => {
      asks += 1;
      return covered;
    };
    await named.send({ text: "hannes, how do I earn Ore?" });
    await named.run();
    expect(asks).toBe(0);
  });
});
