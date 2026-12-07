import { describe, expect, test } from "bun:test";
import { createFakeFilter, createFakeModelGate, createFakeScreen, createFakeSafeguard, passThroughFilter, type FakeModelGate } from "../../contracts/fakes";
import type { ModelDenied } from "../../contracts/model";
import type { FilterReply } from "../../contracts/safety";
import { createSeen } from "../safety/screening";
import { fakeLog } from "../_testkit";
import type { HistoryClient, RawMessage } from "./reader";
import { draftSummary, SUMMARY_NOTE, type RunEnv, type RunRequest } from "./run";

const NAMES: Record<string, string> = { U_ADA: "Ada Lovelace", U_BOB: "Bob Builder" };
const request: RunRequest = { channel: "C_SUM", oldestMs: 0, latestMs: 9_999_999_999_999 };
const chat: RawMessage[] = [
  { ts: "1700000100.000001", user: "U_ADA", text: "anyone tried the kite course?" },
  { ts: "1700000200.000001", user: "U_BOB", text: "yes, the kite course was good" },
  { ts: "1700000300.000001", user: "U_ADA", text: "great, thanks" },
];

// A history that answers with every message in one page, newest first.
const historyOf = (messages: RawMessage[]): HistoryClient => ({
  conversations: {
    async history() {
      return { messages: [...messages].reverse() };
    },
  },
});

type Options = {
  reply?: FakeModelGate["reply"];
  deny?: ModelDenied | null;
  screen?: ReturnType<typeof createFakeScreen>;
  filter?: FilterReply;
  names?: RunEnv["names"];
  client?: HistoryClient;
};

function makeEnv(messages: RawMessage[], options: Options = {}) {
  const safeguard = createFakeSafeguard();
  const ai = createFakeModelGate({ reply: options.reply ?? "- People talked about kites\n- Someone asked a question", deny: options.deny ?? null });
  const env: RunEnv = {
    ai,
    botUserId: "U_BOT",
    botName: "Hannes",
    siteBaseUrl: "https://site.test",
    log: fakeLog(),
    client: options.client ?? historyOf(messages),
    names: options.names ?? (async (id) => NAMES[id] ?? null),
    screen: options.screen ?? createFakeScreen(),
    safeguard,
    seen: createSeen(),
    filter: options.filter ?? passThroughFilter,
  };
  return { env, ai, safeguard };
}

// Lines long enough that a few of them fill a part, so the tests can make many parts without many messages.
const longChat = (count: number): RawMessage[] =>
  Array.from({ length: count }, (_, i) => ({ ts: `${1700000000 + i}.000001`, user: i % 2 === 0 ? "U_ADA" : "U_BOB", text: "x".repeat(480) }));

describe("draftSummary", () => {
  test("labels people, asks the model once, and returns the bullets with what they cover", async () => {
    const { env, ai } = makeEnv(chat);
    const outcome = await draftSummary(env, request);
    expect(outcome).toEqual({ ok: true, draft: { bullets: ["People talked about kites", "Someone asked a question"], covered: 3, capped: false, partial: false } });
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]?.lane).toBe("summary");
    expect(ai.calls[0]?.prompt).toContain("Person 1: anyone tried the kite course?");
  });

  test("no name reaches the model, in any form", async () => {
    const { env, ai } = makeEnv(chat);
    await draftSummary(env, request);
    const sent = ai.calls.map((call) => `${call.system}\n${call.prompt}`).join("\n");
    expect(sent).not.toContain("Ada");
    expect(sent).not.toContain("Bob");
    expect(sent).not.toContain("Lovelace");
  });

  test("a flagged message is reported once, left out of the model input, and reported once across runs", async () => {
    const messages: RawMessage[] = [...chat, { ts: "1700000400.000001", user: "U_BOB", text: "a bad phrase here" }];
    const { env, ai, safeguard } = makeEnv(messages, { screen: createFakeScreen({ "bad phrase": "abuse" }) });
    expect((await draftSummary(env, request)).ok).toBe(true);
    expect(await draftSummary(env, request)).toMatchObject({ ok: true, draft: { covered: 3 } });
    expect(safeguard.events).toHaveLength(1);
    expect(safeguard.events[0]).toMatchObject({ userId: "U_BOB", channelId: "C_SUM", messageTs: "1700000400.000001", dm: false, kind: "abuse" });
    expect(ai.calls[0]?.prompt).not.toContain("bad phrase");
  });

  test("a name Slack will not give fails the run before any model call", async () => {
    const { env, ai } = makeEnv(chat, { names: async () => { throw new Error("users_info_failed"); } });
    expect(await draftSummary(env, request)).toEqual({ ok: false, reason: "names" });
    expect(ai.calls).toEqual([]);
  });

  test("an empty window, or one where every message is flagged, makes no model call", async () => {
    expect(await draftSummary(makeEnv([]).env, request)).toEqual({ ok: false, reason: "empty" });
    const allFlagged = makeEnv([{ ts: "1700000100.000001", user: "U_ADA", text: "bad phrase" }], { screen: createFakeScreen({ "bad phrase": "abuse" }) });
    expect(await draftSummary(allFlagged.env, request)).toEqual({ ok: false, reason: "empty" });
    expect(allFlagged.ai.calls).toEqual([]);
  });

  test("a failed read is reported as a failed read, not as an empty day", async () => {
    const broken: HistoryClient = { conversations: { async history() { throw new Error("channel_not_found"); } } };
    expect(await draftSummary(makeEnv(chat, { client: broken }).env, request)).toEqual({ ok: false, reason: "read" });
  });

  test("a budget or lane refusal is paused; any other refusal is a model failure", async () => {
    expect(await draftSummary(makeEnv(chat, { deny: "budget" }).env, request)).toEqual({ ok: false, reason: "paused" });
    expect(await draftSummary(makeEnv(chat, { deny: "lane_limit" }).env, request)).toEqual({ ok: false, reason: "paused" });
    expect(await draftSummary(makeEnv(chat, { deny: "error" }).env, request)).toEqual({ ok: false, reason: "model" });
    expect(await draftSummary(makeEnv(chat, { reply: "   " }).env, request)).toEqual({ ok: false, reason: "model" });
  });

  test("a bullet that names someone fails the run", async () => {
    expect(await draftSummary(makeEnv(chat, { reply: "- Ada Lovelace agreed" }).env, request)).toEqual({ ok: false, reason: "checks" });
  });

  test("a bullet that carries a label fails the run", async () => {
    expect(await draftSummary(makeEnv(chat, { reply: "- Person 2 asked about it" }).env, request)).toEqual({ ok: false, reason: "checks" });
  });

  test("a bullet the output filter refuses fails the run", async () => {
    const filter = createFakeFilter((text) => (text.includes("kites") ? "url" : null));
    expect(await draftSummary(makeEnv(chat, { filter }).env, request)).toEqual({ ok: false, reason: "checks" });
  });

  test("bullets are cut to the stored length and the stored count", async () => {
    const long = await draftSummary(makeEnv(chat, { reply: `- ${"x".repeat(400)}` }).env, request);
    expect(long.ok && long.draft.bullets[0]?.length).toBe(300);
    const many = Array.from({ length: 12 }, (_, i) => `- point ${i}`).join("\n");
    const outcome = await draftSummary(makeEnv(chat, { reply: many }).env, request);
    expect(outcome.ok && outcome.draft.bullets).toHaveLength(10);
  });

  test("a day cut to four parts is partial: its last bullet says so, and the model is asked once per part and once to merge", async () => {
    const { env, ai } = makeEnv(longChat(60), { reply: "- a point" });
    const outcome = await draftSummary(env, request);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.draft.partial).toBe(true);
    expect(outcome.draft.covered).toBeLessThan(60);
    expect(outcome.draft.bullets.at(-1)).toBe(SUMMARY_NOTE);
    expect(ai.calls).toHaveLength(5);
    expect(ai.calls.at(-1)?.system).toContain("merge");
  });

  test("two parts are merged into one set of bullets, and the day is not partial", async () => {
    const { env, ai } = makeEnv(longChat(13), { reply: "- a point" });
    const outcome = await draftSummary(env, request);
    expect(outcome).toMatchObject({ ok: true, draft: { bullets: ["a point"], covered: 13, partial: false } });
    expect(ai.calls).toHaveLength(3);
  });

  test("a day that hits the message cap is partial and capped, and its last bullet says the summary covers part of it", async () => {
    let next = 0;
    const busy: HistoryClient = {
      conversations: {
        async history() {
          const messages = Array.from({ length: 200 }, () => {
            next += 1;
            return { ts: `${1700000000 + next}.000001`, user: "U_ADA", text: "x" };
          });
          return { messages, response_metadata: { next_cursor: "more" } };
        },
      },
    };
    const { env } = makeEnv([], { client: busy, reply: "- a point" });
    const outcome = await draftSummary(env, request);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.draft.capped).toBe(true);
    expect(outcome.draft.partial).toBe(true);
    expect(outcome.draft.covered).toBeLessThan(5000);
    expect(outcome.draft.bullets.at(-1)).toBe(SUMMARY_NOTE);
  });
});
