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

async function setup(opts: { config?: Partial<Config>; lanes?: Lanes; random?: number; block?: boolean } = {}) {
  const app = fakeApp();
  const lanes: Lanes = { chat: "nice, love that", chime: "NO", memory: "- Building a synth in Rust", ...opts.lanes };
  const ai: FakeModelGate = createFakeModelGate({ reply: (request) => lanes[request.lane] ?? "" });
  const ctx = fakeCtx({ ai, config: { chatEnabled: true, memoryLearningEnabled: true, ...opts.config } });
  const clock = manualTimers();
  const filter = createFakeFilter(() => (opts.block ? "money" : null));
  await createChatModule({ filter, random: () => opts.random ?? 0.1, timers: clock.scheduler }).register(app, ctx);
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

    const yes = await setup({ lanes: { chime: "YES" }, random: 0.1 });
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
