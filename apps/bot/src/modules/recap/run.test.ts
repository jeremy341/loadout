import { describe, expect, test } from "bun:test";
import { createFakeModelGate, type FakeModelGate } from "../../contracts/fakes";
import type { ModelDenied } from "../../contracts/model";
import type { SafeguardEvent, ScreenKind } from "../../contracts/safety";
import { createWindowLimiter } from "../../limits";
import { fakeCtx } from "../_testkit";
import { createSeen } from "../safety/screening";
import type { RecapRequest } from "./command";
import type { RawMessage } from "./read";
import { REPLY_COOLDOWN, REPLY_EMPTY, REPLY_FAILED, REPLY_PAUSED, REPLY_READ_FAILED, REPLY_UNAVAILABLE, runRecap, type RecapEnv } from "./run";

const NOW = Date.parse("2026-12-07T12:00:00Z");
const REQUEST: RecapRequest = { channel: "C_RECAP", user: "U0000000ASK", ts: "1700.000999", window: { kind: "minutes", minutes: 120 } };
// Slack returns newest first.
const HISTORY: RawMessage[] = [
  { ts: "1700.20", user: "U000000GRC1", text: "<@U000000ADA1> can you help with kites" },
  { ts: "1700.10", user: "U000000ADA1", text: "Ada Lovelace here, kites are fun" },
];
const NAMES: Record<string, string> = { U000000ADA1: "Ada Lovelace", U000000GRC1: "Grace" };

type Reply = { channel: string; user: string; text: string };
type Options = {
  history?: RawMessage[];
  reply?: string;
  flagged?: string;
  deny?: ModelDenied | null;
  readFails?: boolean;
  filterBlocks?: boolean;
  aiEnabled?: boolean;
  kind?: ScreenKind;
};

function harness(opts: Options = {}) {
  const replies: Reply[] = [];
  const hits: SafeguardEvent[] = [];
  const gate: FakeModelGate = createFakeModelGate({ reply: opts.reply ?? "- Someone talked about kites\n- Two people asked for help", deny: opts.deny ?? null, enabled: opts.aiEnabled ?? true });
  const ctx = fakeCtx({ ai: gate, now: new Date(NOW) });
  const counts = { reads: 0 };
  const env: RecapEnv = {
    ctx,
    client: {
      conversations: {
        async history() {
          counts.reads += 1;
          if (opts.readFails) throw new Error("not_in_channel");
          return { messages: opts.history ?? HISTORY };
        },
        async replies() {
          return { messages: [] };
        },
      },
    },
    names: async (id) => NAMES[id] ?? null,
    screen: (text) => (opts.flagged && text.includes(opts.flagged) ? { hit: true, kind: opts.kind ?? "unsafe_other" } : { hit: false }),
    safeguard: { async handle(event) { hits.push(event); } },
    seen: createSeen(),
    filter: (text) => (opts.filterBlocks ? { ok: false, reason: "url" } : { ok: true, text }),
    reply: async (request, text) => {
      replies.push({ channel: request.channel, user: request.user, text });
    },
    limiter: createWindowLimiter({ limit: 1, windowMs: 10 * 60_000 }),
    now: () => NOW,
  };
  return { env, ctx, gate, replies, hits, counts };
}

describe("a recap", () => {
  test("is a private reply that counts its messages, and the model sees neutral labels only", async () => {
    const h = harness();
    await runRecap(h.env, REQUEST);
    expect(h.replies).toHaveLength(1);
    const reply = h.replies[0]!;
    expect(reply.user).toBe("U0000000ASK");
    expect(reply.channel).toBe("C_RECAP");
    expect(reply.text).toContain("- Someone talked about kites");
    expect(reply.text).toContain("Covers 2 messages");
    expect(h.ctx.says).toEqual([]);
    expect(h.ctx.dms).toEqual([]);

    expect(h.gate.calls).toHaveLength(1);
    const call = h.gate.calls[0]!;
    expect(call).toMatchObject({ lane: "recap", userId: "U0000000ASK", channelId: "C_RECAP" });
    expect(call.prompt).toContain("Person 1: Person 1 here, kites are fun");
    expect(call.prompt).toContain("Person 2: Person 1 can you help with kites");
    for (const leaked of ["Ada", "Lovelace", "Grace", "U000000ADA1", "U000000GRC1"]) expect(call.prompt).not.toContain(leaked);
  });

  test("a summary that names someone is refused and the neutral line is sent", async () => {
    const h = harness({ reply: "- Ada said kites are fun" });
    await runRecap(h.env, REQUEST);
    expect(h.replies[0]?.text).toBe(REPLY_FAILED);
  });

  test("a safeguarding hit means no model call, one report for its author, and the same neutral line", async () => {
    const h = harness({ flagged: "can you help" });
    await runRecap(h.env, REQUEST);
    expect(h.gate.calls).toEqual([]);
    expect(h.hits).toEqual([{ userId: "U000000GRC1", channelId: "C_RECAP", messageTs: "1700.20", dm: false, kind: "unsafe_other" }]);
    expect(h.replies[0]?.text).toBe(REPLY_FAILED);
  });

  test("a message that was already reported is not reported again by a later recap", async () => {
    const h = harness({ flagged: "can you help" });
    await runRecap(h.env, REQUEST);
    await runRecap(h.env, { ...REQUEST, user: "U0000000OTH1" });
    expect(h.hits).toHaveLength(1);
    expect(h.gate.calls).toEqual([]);
  });

  test("a spent daily budget says recaps are paused", async () => {
    const h = harness({ deny: "budget" });
    await runRecap(h.env, REQUEST);
    expect(h.replies[0]?.text).toBe(REPLY_PAUSED);
  });

  test("any other refusal or a failed model call gives the neutral line", async () => {
    const h = harness({ deny: "error" });
    await runRecap(h.env, REQUEST);
    expect(h.replies[0]?.text).toBe(REPLY_FAILED);
  });

  test("a window with no people's messages says so, and makes no model call", async () => {
    const h = harness({ history: [{ ts: "1700.5", user: "U000000GRC1", bot_id: "B0000000001", text: "beep" }] });
    await runRecap(h.env, REQUEST);
    expect(h.replies[0]?.text).toBe(REPLY_EMPTY);
    expect(h.gate.calls).toEqual([]);
  });

  test("a failed read says so, and makes no model call", async () => {
    const h = harness({ readFails: true });
    await runRecap(h.env, REQUEST);
    expect(h.replies[0]?.text).toBe(REPLY_READ_FAILED);
    expect(h.gate.calls).toEqual([]);
  });

  test("a second recap for the same person within ten minutes is refused before the channel is read", async () => {
    const h = harness();
    await runRecap(h.env, REQUEST);
    const readsBefore = h.counts.reads;
    await runRecap(h.env, REQUEST);
    expect(h.replies[1]?.text).toBe(REPLY_COOLDOWN);
    expect(h.counts.reads).toBe(readsBefore);
    expect(h.gate.calls).toHaveLength(1);
  });

  test("a summary the output filter refuses is never posted in part", async () => {
    const h = harness({ filterBlocks: true });
    await runRecap(h.env, REQUEST);
    expect(h.replies[0]?.text).toBe(REPLY_FAILED);
  });

  test("with the model switched off, recaps say they are unavailable and make no call", async () => {
    const h = harness({ aiEnabled: false });
    await runRecap(h.env, REQUEST);
    expect(h.replies[0]?.text).toBe(REPLY_UNAVAILABLE);
    expect(h.gate.calls).toEqual([]);
  });

  test("more than a hundred messages are said to be cut to the latest hundred", async () => {
    const history: RawMessage[] = Array.from({ length: 101 }, (_, i) => ({ ts: `1700.${String(200 - i).padStart(6, "0")}`, user: "U000000GRC1", text: `hello ${i}` }));
    const h = harness({ history });
    await runRecap(h.env, REQUEST);
    expect(h.replies[0]?.text).toContain("more than 100 messages");
    expect(h.replies[0]?.text).toContain("Covers 100 messages");
  });
});
