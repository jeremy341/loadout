import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realAuth from "@/lib/platform/bot/auth";
import * as realSummariesData from "@/lib/platform/bot/summaries-data";

const CHANNEL = "C0123456789";
const ADMIN = "U9876543210";
const OTHER = "U0123456789";
const ORIGINAL_ADMINS = process.env.BOT_ADMIN_SLACK_IDS;
const getSummary = mock(async () => null as { bullets: string[]; createdAt: string } | null);
const putSummary = mock(async () => undefined);
const deleteSummaries = mock(async () => 2);
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));

mock.module("@/lib/platform/bot/auth", () => ({ ...realAuth, botGuard }));
mock.module("@/lib/platform/bot/summaries-data", () => ({ ...realSummariesData, getSummary, putSummary, deleteSummaries }));
afterAll(() => {
  mock.restore();
  if (ORIGINAL_ADMINS === undefined) delete process.env.BOT_ADMIN_SLACK_IDS;
  else process.env.BOT_ADMIN_SLACK_IDS = ORIGINAL_ADMINS;
});

const { GET, PUT, DELETE } = await import("./route");
const URL_BASE = "http://localhost/api/internal/bot/summaries";
const send = (method: string, body: unknown) => new Request(URL_BASE, { method, body: JSON.stringify(body) });

beforeEach(() => {
  process.env.BOT_ADMIN_SLACK_IDS = ADMIN;
  botGuard.mockResolvedValue({ id: "req", denied: null });
  getSummary.mockClear();
  getSummary.mockResolvedValue(null);
  putSummary.mockClear();
  deleteSummaries.mockClear();
});

describe("GET /api/internal/bot/summaries", () => {
  test("answers null when there is no summary for the day", async () => {
    const res = await GET(new Request(`${URL_BASE}?channelId=${CHANNEL}&day=2026-12-07`));
    expect(await res.json()).toEqual({ summary: null });
  });

  test("answers the bullets and time of a stored summary", async () => {
    getSummary.mockResolvedValueOnce({ bullets: ["Two people asked about hardware"], createdAt: "2026-12-07T20:00:00.000Z" });
    const res = await GET(new Request(`${URL_BASE}?channelId=${CHANNEL}&day=2026-12-07`));
    expect(await res.json()).toEqual({ summary: { bullets: ["Two people asked about hardware"], createdAt: "2026-12-07T20:00:00.000Z" } });
  });

  test("refuses an impossible day", async () => {
    expect((await GET(new Request(`${URL_BASE}?channelId=${CHANNEL}&day=2026-02-31`))).status).toBe(400);
    expect(getSummary).not.toHaveBeenCalled();
  });
});

describe("PUT /api/internal/bot/summaries", () => {
  test("replaces the day's bullets and answers ok", async () => {
    const res = await PUT(send("PUT", { channelId: CHANNEL, day: "2026-12-07", bullets: ["One"] }));
    expect(await res.json()).toEqual({ ok: true });
    expect(putSummary).toHaveBeenCalledWith({ channelId: CHANNEL, day: "2026-12-07", bullets: ["One"] });
  });

  test("refuses more than ten bullets and a text field", async () => {
    expect((await PUT(send("PUT", { channelId: CHANNEL, day: "2026-12-07", bullets: Array(11).fill("x") }))).status).toBe(400);
    expect((await PUT(send("PUT", { channelId: CHANNEL, day: "2026-12-07", bullets: ["x"], text: "raw" }))).status).toBe(400);
    expect(putSummary).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/internal/bot/summaries", () => {
  test("removes the channel's summaries for an admin and answers the count", async () => {
    const res = await DELETE(send("DELETE", { adminSlackId: ADMIN, channelId: CHANNEL }));
    expect(await res.json()).toEqual({ ok: true, removed: 2 });
    expect(deleteSummaries).toHaveBeenCalledWith(ADMIN, CHANNEL, null);
  });

  test("a denied guard answers without deleting", async () => {
    botGuard.mockResolvedValueOnce({ id: "req", denied: Response.json({ error: "unauthorized" }, { status: 401 }) });
    expect((await DELETE(send("DELETE", { adminSlackId: ADMIN, channelId: CHANNEL }))).status).toBe(401);
    expect(deleteSummaries).not.toHaveBeenCalled();
  });

  test("refuses a person who is not a bot admin with 403 forbidden, and deletes nothing", async () => {
    const res = await DELETE(send("DELETE", { adminSlackId: OTHER, channelId: CHANNEL, day: "2026-12-07" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    expect(deleteSummaries).not.toHaveBeenCalled();
  });

  test("answers 503 admin_list_not_configured when no admin list is set, and deletes nothing", async () => {
    delete process.env.BOT_ADMIN_SLACK_IDS;
    const res = await DELETE(send("DELETE", { adminSlackId: ADMIN, channelId: CHANNEL }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "admin_list_not_configured" });
    expect(deleteSummaries).not.toHaveBeenCalled();
  });
});
