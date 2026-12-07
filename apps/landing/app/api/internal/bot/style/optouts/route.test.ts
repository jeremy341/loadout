import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realAuth from "@/lib/platform/bot/auth";
import * as realStyleData from "@/lib/platform/bot/style-data";

const PERSON = "U0123456789";
const styleOptOuts = mock(async () => [PERSON]);
const setStyleOptOut = mock(async () => undefined);
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));

mock.module("@/lib/platform/bot/auth", () => ({ ...realAuth, botGuard }));
mock.module("@/lib/platform/bot/style-data", () => ({ ...realStyleData, styleOptOuts, setStyleOptOut }));
afterAll(() => mock.restore());

const { GET, POST } = await import("./route");
const URL_BASE = "http://localhost/api/internal/bot/style/optouts";

beforeEach(() => {
  botGuard.mockResolvedValue({ id: "req", denied: null });
  styleOptOuts.mockClear();
  setStyleOptOut.mockClear();
});

describe("style opt-outs", () => {
  test("GET answers the opted-out Slack ids", async () => {
    expect(await (await GET(new Request(URL_BASE))).json()).toEqual({ slackIds: [PERSON] });
  });

  test("POST records an opt-out or an opt back in", async () => {
    const res = await POST(new Request(URL_BASE, { method: "POST", body: JSON.stringify({ slackId: PERSON, optedOut: false }) }));
    expect(await res.json()).toEqual({ ok: true });
    expect(setStyleOptOut).toHaveBeenCalledWith(PERSON, false);
  });

  test("POST refuses a channel id and a non-boolean", async () => {
    expect((await POST(new Request(URL_BASE, { method: "POST", body: JSON.stringify({ slackId: "C0123456789", optedOut: true }) }))).status).toBe(400);
    expect((await POST(new Request(URL_BASE, { method: "POST", body: JSON.stringify({ slackId: PERSON, optedOut: "yes" }) }))).status).toBe(400);
    expect(setStyleOptOut).not.toHaveBeenCalled();
  });
});
