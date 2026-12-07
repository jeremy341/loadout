import { describe, expect, test } from "bun:test";
import { createFakeModelGate, type FakeModelGate } from "../../contracts/fakes";
import { filterReply } from "../safety/filter";
import { fakeCtx, MEMBER_ID, ADMIN_ID } from "../_testkit";
import { createBuffer, type Collected, type MessageBuffer } from "./buffer";
import { STYLE_MIN_MESSAGES, STYLE_NOTES_MAX } from "./command";
import { runStyle, type StyleRunEnv } from "./run";

const TRAINING = "C0000000TRAIN";
const NOW = 1_700_000_000_000;
const NAMES: Record<string, string> = { [MEMBER_ID]: "Ada Lovelace", [ADMIN_ID]: "Grace Hopper" };
const identity = (text: string) => ({ ok: true as const, text });

// The text carries no digits, so a number the filter sees in the notes is one the test put there on purpose.
function message(user: string, n: number): Collected {
  return { user, ts: `1700.${String(n).padStart(6, "0")}`, text: "hello there friend", at: NOW };
}

function fill(buffer: MessageBuffer, count: number, user = MEMBER_ID): void {
  for (let i = 0; i < count; i += 1) buffer.add(message(user, i));
}

type Setup = { ctx: ReturnType<typeof fakeCtx>; ai: FakeModelGate; buffer: MessageBuffer; env: StyleRunEnv };

// A context with a training channel and the given fake model. The env is the run's; tests change one piece at a time.
function setup(gate: FakeModelGate = createFakeModelGate({ reply: "- Short sentences.\n- Warm tone." }), site: Record<string, unknown> = {}): Setup {
  const ctx = fakeCtx({
    config: { styleTrainingChannelId: TRAINING, anthropicApiKey: "sk-test", safeguardLeadSlackIds: ["U0000000LEAD"] },
    ai: gate,
    site: site as never,
  });
  const buffer = createBuffer();
  const env: StyleRunEnv = {
    ctx,
    buffer,
    optedOutNow: new Set(),
    names: async (id) => NAMES[id] ?? null,
    filter: identity,
    now: () => NOW,
  };
  return { ctx, ai: gate, buffer, env };
}

const saved = (ctx: Setup["ctx"]) => ctx.site.calls.filter((c) => c.method === "setStyle");
const always = () => true;

describe("style run", () => {
  test("a failed read of the opt-out list runs nothing and keeps the buffer", async () => {
    const { ctx, ai, buffer, env } = setup(undefined, { styleOptOuts: async () => { throw new Error("down"); } });
    fill(buffer, 25);
    expect(await runStyle(env, always)).toBe("failed");
    expect(ai.calls).toHaveLength(0);
    expect(buffer.size()).toBe(25);
  });

  test("too few messages is a quiet skip that keeps them for the next run", async () => {
    const { ctx, ai, buffer, env } = setup();
    fill(buffer, STYLE_MIN_MESSAGES - 1);
    expect(await runStyle(env, always)).toBe("skipped");
    expect(ai.calls).toHaveLength(0);
    expect(buffer.size()).toBe(STYLE_MIN_MESSAGES - 1);
  });

  test("opted-out people are dropped before the count, so they cannot make a run happen", async () => {
    const { ctx, ai, buffer, env } = setup(undefined, { styleOptOuts: async () => ["U_OUT"] });
    fill(buffer, STYLE_MIN_MESSAGES - 2);
    fill(buffer, 5, "U_OUT");
    expect(await runStyle(env, always)).toBe("skipped");
    expect(ai.calls).toHaveLength(0);
    expect(buffer.size()).toBe(STYLE_MIN_MESSAGES - 2);
  });

  test("opt-outs made in this process are dropped too, even before the platform list has them", async () => {
    const { ctx, ai, buffer, env } = setup();
    fill(buffer, STYLE_MIN_MESSAGES);
    fill(buffer, 3, "U_NEW");
    env.optedOutNow = new Set(["U_NEW"]);
    expect(await runStyle(env, always)).toBe("saved");
    expect(ai.calls).toHaveLength(1);
    expect(saved(ctx)).toHaveLength(1);
  });

  test("a good run saves the notes, sends the model neutral labels and no names, and empties the buffer", async () => {
    const { ctx, ai, buffer, env } = setup();
    fill(buffer, STYLE_MIN_MESSAGES + 2, MEMBER_ID);
    fill(buffer, 2, ADMIN_ID);
    expect(await runStyle(env, always)).toBe("saved");
    const [call] = ai.calls;
    expect(call).toMatchObject({ lane: "style", channelId: TRAINING, maxTokens: 600 });
    expect(call?.prompt).toContain("Person 1:");
    expect(call?.prompt).not.toContain("Ada");
    expect(call?.prompt).not.toContain("Grace");
    expect(saved(ctx)[0]?.args).toEqual(["- Short sentences.\n- Warm tone."]);
    expect(buffer.size()).toBe(0);
  });

  test("a name Slack will not give fails the run, and the previous notes are kept", async () => {
    const { ctx, ai, buffer, env } = setup();
    env.names = async () => { throw new Error("user_info_unavailable"); };
    fill(buffer, STYLE_MIN_MESSAGES);
    expect(await runStyle(env, always)).toBe("failed");
    expect(ai.calls).toHaveLength(0);
    expect(saved(ctx)).toHaveLength(0);
  });

  test("a model failure keeps the previous notes", async () => {
    const { ctx, ai, buffer, env } = setup(createFakeModelGate({ deny: "error" }));
    fill(buffer, STYLE_MIN_MESSAGES);
    expect(await runStyle(env, always)).toBe("failed");
    expect(saved(ctx)).toHaveLength(0);
  });

  test("a reply that names someone is refused, and nothing is saved", async () => {
    const { ctx, ai, buffer, env } = setup(createFakeModelGate({ reply: "- Ada Lovelace writes short lines" }));
    fill(buffer, STYLE_MIN_MESSAGES);
    expect(await runStyle(env, always)).toBe("failed");
    expect(saved(ctx)).toHaveLength(0);
  });

  test("a reply that uses a label is refused, and nothing is saved", async () => {
    const { ctx, ai, buffer, env } = setup(createFakeModelGate({ reply: "- Person 1 writes short lines" }));
    fill(buffer, STYLE_MIN_MESSAGES);
    expect(await runStyle(env, always)).toBe("failed");
    expect(saved(ctx)).toHaveLength(0);
  });

  test("a reply with a digit is refused, even when the messages hold that number, and the old notes stay", async () => {
    const { ctx, ai, buffer, env } = setup(createFakeModelGate({ reply: "- Replies are under 15 words" }));
    env.filter = filterReply;
    fill(buffer, STYLE_MIN_MESSAGES);
    expect(await runStyle(env, always)).toBe("failed");
    expect(saved(ctx)).toHaveLength(0);
  });

  test("notes are cut to the stored limit before they are saved", async () => {
    const { ctx, ai, buffer, env } = setup(createFakeModelGate({ reply: "x".repeat(STYLE_NOTES_MAX + 500) }));
    fill(buffer, STYLE_MIN_MESSAGES);
    expect(await runStyle(env, always)).toBe("saved");
    expect(String(saved(ctx)[0]?.args[0])).toHaveLength(STYLE_NOTES_MAX);
  });

  test("a stop during the run saves nothing (stale), and the buffer is still emptied", async () => {
    const { ctx, ai, buffer, env } = setup();
    fill(buffer, STYLE_MIN_MESSAGES);
    expect(await runStyle(env, () => false)).toBe("stale");
    expect(saved(ctx)).toHaveLength(0);
    expect(buffer.size()).toBe(0);
  });

  test("a failed save reports failure, and nothing is written", async () => {
    const attempts: string[] = [];
    const { buffer, env } = setup(undefined, { setStyle: async (notes: string) => { attempts.push(notes); throw new Error("store down"); } });
    fill(buffer, STYLE_MIN_MESSAGES);
    expect(await runStyle(env, always)).toBe("failed");
    expect(attempts).toHaveLength(1);
  });
});
