import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realAuth from "@/lib/platform/bot/auth";
import * as realMemoryData from "@/lib/platform/bot/memory-data";

const PERSON = "U0123456789";
const setConsent = mock(async () => undefined);
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));

mock.module("@/lib/platform/bot/auth", () => ({ ...realAuth, botGuard }));
mock.module("@/lib/platform/bot/memory-data", () => ({ ...realMemoryData, setConsent }));
afterAll(() => mock.restore());

const { POST } = await import("./route");
const send = (body: unknown) => new Request("http://localhost/api/internal/bot/memory/consent", { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  botGuard.mockResolvedValue({ id: "req", denied: null });
  setConsent.mockClear();
});

describe("POST /api/internal/bot/memory/consent", () => {
  test("records the opt-out and answers ok", async () => {
    const res = await POST(send({ slackId: PERSON, optedIn: false }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(setConsent).toHaveBeenCalledWith(PERSON, false);
  });

  test("refuses a non-boolean choice and an unknown field", async () => {
    expect((await POST(send({ slackId: PERSON, optedIn: "no" }))).status).toBe(400);
    expect((await POST(send({ slackId: PERSON, optedIn: true, facts: [] }))).status).toBe(400);
    expect(setConsent).not.toHaveBeenCalled();
  });

  test("refuses new opt-ins", async () => {
    expect((await POST(send({ slackId: PERSON, optedIn: true }))).status).toBe(400);
    expect(setConsent).not.toHaveBeenCalled();
  });

  test("a failed write answers 503 without the person's id", async () => {
    setConsent.mockRejectedValueOnce(new Error(`could not change ${PERSON}`));
    const res = await POST(send({ slackId: PERSON, optedIn: false }));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain(PERSON);
  });
});
