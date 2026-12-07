import { describe, expect, test } from "bun:test";
import { createFakeModelGate, createFakeScreen, createFakeSafeguard, passThroughFilter, type FakeModelGate } from "../../contracts/fakes";
import { SiteError, type DailySummary } from "../../types";
import { ADMIN_ID, CHANNEL, MEMBER_ID, fakeApp, fakeCtx, type FakeSite } from "../_testkit";
import { createSummaryModule } from "./index";
import { hintText, REPLY_ADMIN_LIST, REPLY_COOLDOWN, REPLY_DELETE_FAILED, REPLY_FORBIDDEN, REPLY_NOT_ADMIN, REPLY_SAVE_FAILED, REPLY_UNAVAILABLE } from "./replies";

const NOW = Date.parse("2026-12-07T10:00:00.000Z");
const TS = "1796000900.000001";
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

type Setup = {
  history?: { ts: string; user?: string; text?: string; subtype?: string; bot_id?: string }[];
  reply?: FakeModelGate["reply"];
  aiEnabled?: boolean;
  site?: Partial<FakeSite>;
  screen?: ReturnType<typeof createFakeScreen>;
  scheduled?: boolean;
};

function setup(options: Setup = {}) {
  const app = fakeApp();
  const ai = createFakeModelGate({ reply: options.reply ?? "- Someone talked about kites", enabled: options.aiEnabled ?? true });
  const ctx = fakeCtx({
    config: { summaryChannelIds: [CHANNEL], anthropicApiKey: "sk-test", adminSlackIds: [ADMIN_ID] },
    now: new Date(NOW),
    ai,
    site: options.site,
  });
  const safeguard = createFakeSafeguard();
  const queued: number[] = [];
  const timers = { setTimer: (_fn: () => void, ms: number) => (queued.push(ms), 0), clearTimer: () => {} };
  app.history = options.history ?? [{ ts: "1796000100.000001", user: MEMBER_ID, text: "kites are fun" }];
  createSummaryModule({
    safeguard,
    screen: options.screen ?? createFakeScreen(),
    filter: passThroughFilter,
    now: () => NOW,
    timers,
    scheduled: options.scheduled ?? false,
  }).register(app, ctx);
  const send = (text: string, extra: Record<string, unknown> = {}) =>
    app.events.get("message")?.({ event: { channel: CHANNEL, channel_type: "channel", user: MEMBER_ID, text, ts: TS, ...extra } });
  return { app, ctx, ai, safeguard, queued, send };
}

async function deleteAsAdmin(deleteSummaries: FakeSite["deleteSummaries"], target = "all") {
  const { ctx, app, send } = setup({ site: { deleteSummaries } });
  await send("Hannes:compact delete " + target, { user: ADMIN_ID });
  await settle();
  return { ctx, app };
}

function recordDeletion(removed: number) {
  const calls: unknown[][] = [];
  const deleteSummaries: FakeSite["deleteSummaries"] = async (...args) => {
    calls.push(args);
    return { removed };
  };
  return { calls, deleteSummaries };
}

describe("summary module", () => {
  test("registers nothing when no channel is listed", () => {
    const app = fakeApp();
    createSummaryModule({ safeguard: createFakeSafeguard() }).register(app, fakeCtx());
    expect(app.events.size).toBe(0);
  });

  test("compact posts a summary in the thread of the request, and stores nothing", async () => {
    const { ctx, ai, send, app } = setup();
    await send("Hannes:compact");
    await settle();
    expect(ctx.says).toHaveLength(1);
    expect(ctx.says[0]?.threadTs).toBe(TS);
    expect(ctx.says[0]?.text).toContain("Summary of today so far");
    expect(ctx.says[0]?.text).toContain("Someone talked about kites");
    expect(ai.calls).toHaveLength(1);
    expect(ctx.site.calls.some((call) => call.method === "putSummary")).toBe(false);
    expect(app.ephemerals).toEqual([]);
  });

  test("a request in a thread is answered in that thread", async () => {
    const { ctx, send } = setup();
    await send("Hannes:compact", { thread_ts: "1796000000.000001" });
    await settle();
    expect(ctx.says[0]?.threadTs).toBe("1796000000.000001");
  });

  test("a refused model is said privately, not posted", async () => {
    const { ctx, app, send } = setup({ aiEnabled: false });
    await send("Hannes:compact");
    await settle();
    expect(ctx.says).toEqual([]);
    expect(app.ephemerals[0]?.text).toBe(REPLY_UNAVAILABLE);
  });

  test("one request per channel per ten minutes, and the second is said privately", async () => {
    const { ctx, app, send } = setup();
    await send("Hannes:compact");
    await send("Hannes:yesterday");
    await settle();
    expect(ctx.says).toHaveLength(1);
    expect(app.ephemerals[0]?.text).toBe(REPLY_COOLDOWN);
  });

  test("a hint for a bad form is private and does not use the allowance", async () => {
    const { ctx, app, send } = setup();
    await send("Hannes:compact dance");
    await send("Hannes:compact");
    await settle();
    expect(app.ephemerals[0]?.text).toBe(hintText("Hannes"));
    expect(ctx.says).toHaveLength(1);
  });

  test("yesterday reads a stored summary, in the thread, with no model call", async () => {
    const stored: DailySummary = { bullets: ["A stored point"], createdAt: "2026-12-07T00:06:00.000Z" };
    const { ctx, ai, send } = setup({ site: { summary: async () => stored } });
    await send("Hannes:yesterday");
    await settle();
    expect(ctx.says[0]?.text).toContain("Summary of 2026-12-06");
    expect(ctx.says[0]?.text).toContain("A stored point");
    expect(ai.calls).toEqual([]);
  });

  test("yesterday makes and stores a missing summary, then posts it", async () => {
    const puts: { day: string; bullets: string[] }[] = [];
    const { ctx, ai, send } = setup({
      site: {
        summary: async () => null,
        putSummary: async (_channel: string, day: string, bullets: string[]) => {
          puts.push({ day, bullets });
        },
      },
    });
    await send("Hannes:yesterday");
    await settle();
    expect(ai.calls).toHaveLength(1);
    expect(puts).toEqual([{ day: "2026-12-06", bullets: ["Someone talked about kites"] }]);
    expect(ctx.says[0]?.text).toContain("Summary of 2026-12-06");
  });

  test("a summary that cannot be saved is not posted, and the person is told", async () => {
    const { ctx, app, send } = setup({
      site: {
        summary: async () => null,
        putSummary: async () => {
          throw new SiteError("server_error", 503);
        },
      },
    });
    await send("Hannes:yesterday");
    await settle();
    expect(ctx.says).toEqual([]);
    expect(app.ephemerals[0]?.text).toBe(REPLY_SAVE_FAILED);
  });

  test("a flagged message is reported and left out of the summary", async () => {
    const { ctx, ai, safeguard, send } = setup({
      history: [
        { ts: "1796000100.000001", user: MEMBER_ID, text: "kites are fun" },
        { ts: "1796000200.000001", user: MEMBER_ID, text: "a bad phrase here" },
      ],
      screen: createFakeScreen({ "bad phrase": "abuse" }),
    });
    await send("Hannes:compact");
    await settle();
    expect(safeguard.events).toHaveLength(1);
    expect(ai.calls[0]?.prompt).not.toContain("bad phrase");
    expect(ctx.says).toHaveLength(1);
  });

  test("a person who is not a bot admin is told a summary is not theirs to delete, and the attempt is audited", async () => {
    const { ctx, app, send } = setup();
    await send("Hannes:compact delete all");
    await settle();
    expect(app.ephemerals[0]?.text).toBe(REPLY_NOT_ADMIN);
    expect(ctx.site.audits).toEqual([{ actorSlackId: MEMBER_ID, actorKind: "staff", action: "summaries_deleted", result: "denied", reason: "not_admin" }]);
    expect(ctx.site.calls.some((call) => call.method === "deleteSummaries")).toBe(false);
  });

  test("an admin deletes one day, and the platform audits that, so the bot writes nothing", async () => {
    const { calls, deleteSummaries } = recordDeletion(1);
    const { ctx, app } = await deleteAsAdmin(deleteSummaries, "2026-12-06");
    expect(calls).toEqual([[ADMIN_ID, CHANNEL, "2026-12-06"]]);
    expect(app.ephemerals[0]?.text).toBe("Removed the stored summary for 2026-12-06.");
    expect(ctx.site.audits).toEqual([]);
  });

  test("an admin deletes every summary of the channel", async () => {
    const { calls, deleteSummaries } = recordDeletion(3);
    const { app } = await deleteAsAdmin(deleteSummaries);
    expect(calls).toEqual([[ADMIN_ID, CHANNEL, undefined]]);
    expect(app.ephemerals[0]?.text).toBe("Removed 3 stored summaries for this channel.");
  });

  test("a refusal by the platform is said plainly and audited as denied", async () => {
    const { ctx, app } = await deleteAsAdmin(async () => {
      throw new SiteError("forbidden", 403);
    });
    expect(app.ephemerals[0]?.text).toBe(REPLY_FORBIDDEN);
    expect(ctx.site.audits).toEqual([{ actorSlackId: ADMIN_ID, actorKind: "staff", action: "summaries_deleted", result: "denied", reason: "forbidden" }]);
  });

  test("an empty platform admin list is said plainly and audited as denied", async () => {
    const { ctx, app } = await deleteAsAdmin(async () => {
      throw new SiteError("admin_list_not_configured", 503);
    });
    expect(app.ephemerals[0]?.text).toBe(REPLY_ADMIN_LIST);
    expect(ctx.site.audits[0]).toMatchObject({ action: "summaries_deleted", result: "denied", reason: "admin_list_not_configured" });
  });

  test("any other failure of a delete is audited as an error, and said without detail", async () => {
    const { ctx, app } = await deleteAsAdmin(async () => {
      throw new SiteError("server_error", 503);
    });
    expect(app.ephemerals[0]?.text).toBe(REPLY_DELETE_FAILED);
    expect(ctx.site.audits[0]).toMatchObject({ action: "summaries_deleted", result: "error", reason: "server_error" });
  });

  test("the daily run is set up when it is not switched off", async () => {
    const { queued } = setup({ scheduled: true });
    await settle();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toBeGreaterThan(0);
  });
});
