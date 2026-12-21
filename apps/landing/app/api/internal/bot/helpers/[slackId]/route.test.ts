import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realAuth from "@/lib/platform/bot/auth";
import * as realHelpersData from "@/lib/platform/bot/helpers-data";

const ADMIN = "U0123456789";
const OTHER = "U9876543210";
const HELPER = "U0000000001";
const ORIGINAL_ADMINS = process.env.BOT_ADMIN_SLACK_IDS;
const removeHelper = mock(async () => ({ ok: true as const }) as { ok: true } | { ok: false; code: "forbidden" });
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));

mock.module("@/lib/platform/bot/auth", () => ({ ...realAuth, botGuard }));
mock.module("@/lib/platform/bot/helpers-data", () => ({ ...realHelpersData, removeHelper }));
afterAll(() => {
  mock.restore();
  if (ORIGINAL_ADMINS === undefined) delete process.env.BOT_ADMIN_SLACK_IDS;
  else process.env.BOT_ADMIN_SLACK_IDS = ORIGINAL_ADMINS;
});

const { DELETE } = await import("./route");
const call = (admin: string) =>
  DELETE(new Request(`http://localhost/api/internal/bot/helpers/${HELPER}?adminSlackId=${admin}`, { method: "DELETE" }), {
    params: Promise.resolve({ slackId: HELPER }),
  });

beforeEach(() => {
  process.env.BOT_ADMIN_SLACK_IDS = ADMIN;
  removeHelper.mockClear();
});

describe("DELETE /api/internal/bot/helpers/<slackId>", () => {
  test("an admin removes a helper", async () => {
    const res = await call(ADMIN);
    expect(res.status).toBe(200);
    expect(removeHelper).toHaveBeenCalledTimes(1);
  });

  test("anyone else is refused 403 without a write", async () => {
    const res = await call(OTHER);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    expect(removeHelper).not.toHaveBeenCalled();
  });

  test("an empty admin list is a setup error (503), like the sibling routes", async () => {
    process.env.BOT_ADMIN_SLACK_IDS = "";
    const res = await call(ADMIN);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "admin_list_not_configured" });
    expect(removeHelper).not.toHaveBeenCalled();
  });
});
