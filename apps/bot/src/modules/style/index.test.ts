import { describe, expect, test } from "bun:test";
import type { ModelGate } from "../../contracts/model";
import { createFakeModelGate } from "../../contracts/fakes";
import type { SafeguardEvent } from "../../contracts/safety";
import { SiteError } from "../../types";
import { ADMIN_ID, MEMBER_ID, CHANNEL, fakeApp, fakeCtx } from "../_testkit";
import { STYLE_INTERVAL_MS, STYLE_MIN_MESSAGES } from "./command";
import { createStyleModule } from "./index";

const TRAINING = "C0000000TRAIN";
const DM = "D0000000DM01";
const LEAD = "U0000000LEAD";
const NOW = new Date("2026-12-07T10:00:00.000Z");
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

type Clock = { timers: { setTimer(fn: () => void, ms: number): unknown; clearTimer(handle: unknown): void }; pending: Map<number, { fn: () => void; ms: number }> };

// Timers the test fires by hand, so a run happens when the test says so.
function fakeClock(): Clock {
  const pending = new Map<number, { fn: () => void; ms: number }>();
  let next = 1;
  return {
    pending,
    timers: {
      setTimer(fn, ms) {
        const id = next++;
        pending.set(id, { fn, ms });
        return id;
      },
      clearTimer(handle) {
        pending.delete(handle as number);
      },
    },
  };
}

async function fireLatest(clock: Clock): Promise<void> {
  const id = [...clock.pending.keys()].at(-1);
  if (id === undefined) throw new Error("no timer is pending");
  const entry = clock.pending.get(id);
  clock.pending.delete(id);
  entry?.fn();
  await settle();
}

let stamp = 0;
const event = (overrides: Record<string, unknown>) => ({ ts: `1700.${String((stamp += 1)).padStart(6, "0")}`, ...overrides });
const adminText = (text: string, channel = TRAINING) => event({ channel, channel_type: "channel", user: ADMIN_ID, text });
const memberText = (text: string, channel = TRAINING) => event({ channel, channel_type: "channel", user: MEMBER_ID, text });
const memberDm = (text: string) => event({ channel: DM, channel_type: "im", user: MEMBER_ID, text });

function setup(opts: { ai?: ModelGate; site?: Record<string, unknown>; screen?: (text: string) => { hit: false } | { hit: true; kind: "self_harm" } } = {}) {
  const app = fakeApp();
  const ai = createFakeModelGate({ reply: "- Short sentences.\n- Warm tone." });
  const ctx = fakeCtx({
    config: { styleTrainingChannelId: TRAINING, anthropicApiKey: "sk-test", safeguardLeadSlackIds: [LEAD] },
    ai: opts.ai ?? ai,
    site: opts.site as never,
  });
  const safeguard = { events: [] as SafeguardEvent[], async handle(e: SafeguardEvent) { this.events.push(e); } };
  const clock = fakeClock();
  createStyleModule({ safeguard, screen: opts.screen ?? (() => ({ hit: false })), filter: (text) => ({ ok: true, text }), now: () => NOW.getTime(), timers: clock.timers }).register(app, ctx);
  const send = async (e: Record<string, unknown>) => app.events.get("message")?.({ event: e });
  return { app, ai, ctx, safeguard, clock, send };
}

async function collect(s: ReturnType<typeof setup>, count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) await s.send(memberText(`plain message ${i} about a thing`));
}

const setStyleCalls = (ctx: ReturnType<typeof setup>["ctx"]) => ctx.site.calls.filter((c) => c.method === "setStyle");
const lastPrivate = (app: ReturnType<typeof setup>["app"]) => app.ephemerals.at(-1)?.text ?? "";

describe("style training module", () => {
  test("registers nothing when no training channel is set", () => {
    const app = fakeApp();
    createStyleModule({ safeguard: { async handle() {} } }).register(app, fakeCtx({ config: { styleTrainingChannelId: "" } }));
    expect(app.events.size).toBe(0);
  });

  test("an admin's start is private, audited, and schedules a run every six hours", async () => {
    const s = setup();
    await s.send(adminText("Hannes:train start"));
    expect(lastPrivate(s.app)).toContain("Style training is on.");
    expect(s.ctx.site.audits[0]).toMatchObject({ actorSlackId: ADMIN_ID, actorKind: "staff", action: "training_started", result: "ok" });
    expect([...s.clock.pending.values()].map((p) => p.ms)).toEqual([STYLE_INTERVAL_MS]);
  });

  test("starting twice says so and writes no second audit", async () => {
    const s = setup();
    await s.send(adminText("Hannes:train start"));
    await s.send(adminText("Hannes:train start"));
    expect(lastPrivate(s.app)).toContain("already on");
    expect(s.ctx.site.audits).toHaveLength(1);
  });

  test("a non-admin's start is refused privately, and the refusal is audited", async () => {
    const s = setup();
    await s.send(memberText("Hannes:train start"));
    expect(lastPrivate(s.app)).toBe("Only admins can manage style training.");
    expect(s.ctx.site.audits[0]).toMatchObject({ actorSlackId: MEMBER_ID, action: "training_started", result: "denied", reason: "not_admin" });
    expect(s.clock.pending.size).toBe(0);
  });

  test("an admin's command outside the training channel is refused and audited", async () => {
    const s = setup();
    await s.send(adminText("Hannes:train start", CHANNEL));
    expect(lastPrivate(s.app)).toBe("Style training runs only in the training channel.");
    expect(s.ctx.site.audits[0]).toMatchObject({ action: "training_started", result: "denied", reason: "wrong_channel" });
    expect(s.clock.pending.size).toBe(0);
  });

  test("status says on or off, the last run, and that a restart turns training off, and is not audited", async () => {
    const s = setup();
    await s.send(adminText("Hannes:train status"));
    expect(lastPrivate(s.app)).toBe("Style training is off. No run yet. A restart turns training off.");
    expect(s.ctx.site.audits).toHaveLength(0);
  });

  test("a bare trigger or an unknown word gets the hint, privately", async () => {
    const s = setup();
    await s.send(adminText("Hannes:train"));
    expect(lastPrivate(s.app)).toBe("Use Hannes:train start, status, stop or stop clear.");
  });

  test("stop clear clears the notes through the platform and says so, and a refused clear says it did not", async () => {
    const s = setup();
    await s.send(adminText("Hannes:train start"));
    await s.send(adminText("Hannes:train stop clear"));
    expect(s.ctx.site.calls.some((c) => c.method === "clearStyle")).toBe(true);
    expect(lastPrivate(s.app)).toBe("Style training is off. The style notes are cleared.");
    expect(s.ctx.site.audits.at(-1)).toMatchObject({ action: "training_stopped", result: "ok", reason: "clear" });
    expect(s.clock.pending.size).toBe(0);

    const refused = setup({ site: { clearStyle: async () => { throw new SiteError("forbidden", 403); } } });
    await refused.send(adminText("Hannes:train start"));
    await refused.send(adminText("Hannes:train stop clear"));
    expect(lastPrivate(refused.app)).toContain("I could not clear the style notes");
    expect(lastPrivate(refused.app)).not.toContain("are cleared");
    expect(refused.ctx.site.audits.at(-1)).toMatchObject({ action: "training_stopped", result: "error", reason: "clear_failed forbidden" });
  });

  test("only person messages in the training channel are collected: bots, edits, joins, other channels and the trigger are not", async () => {
    const s = setup();
    await s.send(adminText("Hannes:train start"));
    await collect(s, STYLE_MIN_MESSAGES - 1);
    await s.send(event({ channel: TRAINING, channel_type: "channel", user: "U_BOT", bot_id: "B1", text: "bot says hello there" }));
    await s.send(event({ channel: TRAINING, channel_type: "channel", user: MEMBER_ID, subtype: "message_changed", text: "an edit" }));
    await s.send(event({ channel: TRAINING, channel_type: "channel", user: MEMBER_ID, subtype: "channel_join", text: "joined" }));
    await s.send(memberText("a message elsewhere", CHANNEL));
    await s.send(adminText("Hannes:train status"));
    await fireLatest(s.clock);
    expect(s.ctx.ai.calls).toHaveLength(0);
    await s.send(memberText("the twentieth message"));
    await fireLatest(s.clock);
    expect(s.ctx.ai.calls).toHaveLength(1);
    expect(s.ctx.ai.calls[0]).toMatchObject({ lane: "style" });
  });

  test("a flagged message goes to the safeguard route and is never kept", async () => {
    const s = setup({ screen: (text) => (text.includes("FLAGGED") ? { hit: true, kind: "self_harm" } : { hit: false }) });
    await s.send(adminText("Hannes:train start"));
    await collect(s, STYLE_MIN_MESSAGES - 1);
    await s.send(memberText("FLAGGED words here"));
    expect(s.safeguard.events).toEqual([{ userId: MEMBER_ID, channelId: TRAINING, messageTs: expect.any(String), dm: false, kind: "self_harm" }]);
    await fireLatest(s.clock);
    expect(s.ctx.ai.calls).toHaveLength(0);
  });

  test("a run saves the notes, and the status then says the last run did not fail", async () => {
    const s = setup();
    await s.send(adminText("Hannes:train start"));
    await collect(s, STYLE_MIN_MESSAGES);
    await fireLatest(s.clock);
    expect(setStyleCalls(s.ctx)[0]?.args).toEqual(["- Short sentences.\n- Warm tone."]);
    await s.send(adminText("Hannes:train status"));
    expect(lastPrivate(s.app)).toContain("did not fail");
  });

  test("a failed run keeps the previous notes, and the status says it failed", async () => {
    const s = setup({ ai: createFakeModelGate({ deny: "error" }) });
    await s.send(adminText("Hannes:train start"));
    await collect(s, STYLE_MIN_MESSAGES);
    await fireLatest(s.clock);
    expect(setStyleCalls(s.ctx)).toHaveLength(0);
    await s.send(adminText("Hannes:train status"));
    expect(lastPrivate(s.app)).toContain("failed, and the previous notes were kept");
  });

  test("a stop during a run saves nothing", async () => {
    const held: { release?: () => void } = {};
    const gate: ModelGate = {
      enabled: () => true,
      tokensUsedToday: () => 0,
      call: () => new Promise((resolve) => { held.release = () => resolve({ ok: true, text: "- Short.", tokens: 1 }); }),
    };
    const s = setup({ ai: gate });
    await s.send(adminText("Hannes:train start"));
    await collect(s, STYLE_MIN_MESSAGES);
    await fireLatest(s.clock);
    await s.send(adminText("Hannes:train stop"));
    held.release?.();
    await settle();
    expect(setStyleCalls(s.ctx)).toHaveLength(0);
  });

  test("a person's 'style off' by direct message drops their buffered messages, saves the opt-out, and confirms it", async () => {
    const s = setup();
    await s.send(adminText("Hannes:train start"));
    await collect(s, STYLE_MIN_MESSAGES - 1);
    await s.send(memberDm("style off"));
    expect(s.ctx.site.calls.find((c) => c.method === "setStyleOptOut")?.args).toEqual([MEMBER_ID, true]);
    expect(s.ctx.says.at(-1)).toMatchObject({ channel: DM });
    expect(s.ctx.says.at(-1)?.text).toContain("will no longer be used");
    await collect(s, 3);
    await fireLatest(s.clock);
    expect(s.ctx.ai.calls).toHaveLength(0);
  });

  test("'style on' saves the opt-in and collection resumes", async () => {
    const s = setup();
    await s.send(adminText("Hannes:train start"));
    await s.send(memberDm("style off"));
    await s.send(memberDm("Style On"));
    expect(s.ctx.site.calls.filter((c) => c.method === "setStyleOptOut").at(-1)?.args).toEqual([MEMBER_ID, false]);
    expect(s.ctx.says.at(-1)?.text).toBe("Your messages can be used for style notes again.");
    await collect(s, STYLE_MIN_MESSAGES);
    await fireLatest(s.clock);
    expect(s.ctx.ai.calls).toHaveLength(1);
  });

  test("the opt-out words in a channel are ordinary messages", async () => {
    const s = setup();
    await s.send(adminText("Hannes:train start"));
    await s.send(memberText("style off"));
    expect(s.ctx.site.calls.some((c) => c.method === "setStyleOptOut")).toBe(false);
    expect(s.ctx.says).toEqual([]);
  });

  test("an opt-out the platform does not save is not confirmed, and the person stays out until a restart", async () => {
    const s = setup({ site: { setStyleOptOut: async () => { throw new SiteError("store_unavailable", 503); } } });
    await s.send(adminText("Hannes:train start"));
    await s.send(memberDm("style off"));
    expect(s.ctx.says.at(-1)?.text).toContain("I could not save that on the platform");
    await collect(s, STYLE_MIN_MESSAGES);
    await fireLatest(s.clock);
    expect(s.ctx.ai.calls).toHaveLength(0);
  });

  test("a non-admin's stop sent in a direct message is refused and audited", async () => {
    const s = setup();
    await s.send(event({ channel: DM, channel_type: "im", user: MEMBER_ID, text: "Hannes:train stop" }));
    expect(s.ctx.site.audits[0]).toMatchObject({ action: "training_stopped", result: "denied", reason: "not_admin" });
  });

});
