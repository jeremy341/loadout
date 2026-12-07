import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realAuth from "@/lib/platform/bot/auth";
import * as realStyleData from "@/lib/platform/bot/style-data";

const ADMIN = "U0123456789";
const OTHER = "U9876543210";
const ORIGINAL_ADMINS = process.env.BOT_ADMIN_SLACK_IDS;
const getStyle = mock(async () => ({ notes: "Be kind", updatedAt: "2026-12-06T09:00:00.000Z" }));
const putStyle = mock(async () => undefined);
const clearStyle = mock(async () => undefined);
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));

mock.module("@/lib/platform/bot/auth", () => ({ ...realAuth, botGuard }));
mock.module("@/lib/platform/bot/style-data", () => ({ ...realStyleData, getStyle, putStyle, clearStyle }));
afterAll(() => {
  mock.restore();
  if (ORIGINAL_ADMINS === undefined) delete process.env.BOT_ADMIN_SLACK_IDS;
  else process.env.BOT_ADMIN_SLACK_IDS = ORIGINAL_ADMINS;
});

const { GET, PUT, DELETE } = await import("./route");
const URL_BASE = "http://localhost/api/internal/bot/style";
const send = (method: string, body: unknown) => new Request(URL_BASE, { method, body: JSON.stringify(body) });

beforeEach(() => {
  process.env.BOT_ADMIN_SLACK_IDS = ADMIN;
  botGuard.mockResolvedValue({ id: "req", denied: null });
  getStyle.mockClear();
  putStyle.mockClear();
  clearStyle.mockClear();
});

describe("style notes", () => {
  test("GET answers the notes and their time", async () => {
    expect(await (await GET(new Request(URL_BASE))).json()).toEqual({ notes: "Be kind", updatedAt: "2026-12-06T09:00:00.000Z" });
  });

  test("PUT stores trimmed notes and answers ok", async () => {
    expect(await (await PUT(send("PUT", { notes: "  Keep it short  " }))).json()).toEqual({ ok: true });
    expect(putStyle).toHaveBeenCalledWith("Keep it short");
  });

  test("PUT refuses blank or over-long notes", async () => {
    expect((await PUT(send("PUT", { notes: "   " }))).status).toBe(400);
    expect((await PUT(send("PUT", { notes: "x".repeat(1501) }))).status).toBe(400);
    expect(putStyle).not.toHaveBeenCalled();
  });

  test("DELETE clears the notes for an admin", async () => {
    expect(await (await DELETE(send("DELETE", { adminSlackId: ADMIN }))).json()).toEqual({ ok: true });
    expect(clearStyle).toHaveBeenCalledWith(ADMIN);
  });

  test("DELETE refuses a missing admin id", async () => {
    expect((await DELETE(send("DELETE", {}))).status).toBe(400);
    expect(clearStyle).not.toHaveBeenCalled();
  });

  test("DELETE refuses a person who is not a bot admin with 403 forbidden, and clears nothing", async () => {
    const res = await DELETE(send("DELETE", { adminSlackId: OTHER }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    expect(clearStyle).not.toHaveBeenCalled();
  });

  test("DELETE answers 503 admin_list_not_configured when no admin list is set, and clears nothing", async () => {
    delete process.env.BOT_ADMIN_SLACK_IDS;
    const res = await DELETE(send("DELETE", { adminSlackId: ADMIN }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "admin_list_not_configured" });
    expect(clearStyle).not.toHaveBeenCalled();
  });

  test("PUT takes no admin id, so the admin gate does not apply to it", async () => {
    expect((await PUT(send("PUT", { notes: "Keep it short" }))).status).toBe(200);
    expect(putStyle).toHaveBeenCalledWith("Keep it short");
  });
});
