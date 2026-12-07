import { beforeEach, describe, expect, mock, test } from "bun:test";
import { getFulfillerAlerts, putFulfillerAlerts } from "./handlers";

const readAlertState = mock(async () => ({ fulfiller: true, on: false }) as { fulfiller: boolean; on: boolean });
const setAlerts = mock(async (slackId: string, on: boolean) => ({ ok: true as const, on }) as { ok: true; on: boolean } | { ok: false; code: "not_fulfiller" });
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));

const GET = (request: Request) => getFulfillerAlerts(request, { guard: botGuard, read: readAlertState });
const PUT = (request: Request) => putFulfillerAlerts(request, { guard: botGuard, write: setAlerts });

const URL_BASE = "http://localhost/api/internal/bot/fulfiller-alerts";
const put = (body: unknown) => new Request(URL_BASE, { method: "PUT", body: JSON.stringify(body) });

beforeEach(() => {
  botGuard.mockResolvedValue({ id: "req", denied: null });
  readAlertState.mockResolvedValue({ fulfiller: true, on: false });
  setAlerts.mockResolvedValue({ ok: true, on: true });
  readAlertState.mockClear();
  setAlerts.mockClear();
});

describe("GET /api/internal/bot/fulfiller-alerts", () => {
  test("answers the person's fulfiller flag and switch", async () => {
    readAlertState.mockResolvedValueOnce({ fulfiller: true, on: true });
    const res = await GET(new Request(`${URL_BASE}?slackId=U12345678`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ fulfiller: true, on: true });
    expect(readAlertState).toHaveBeenCalledWith("U12345678");
  });

  test("refuses a bad or extra query parameter", async () => {
    expect((await GET(new Request(`${URL_BASE}?slackId=C12345678`))).status).toBe(400);
    expect((await GET(new Request(`${URL_BASE}?slackId=U12345678&x=1`))).status).toBe(400);
    expect(readAlertState).not.toHaveBeenCalled();
  });

  test("answers the guard's refusal before anything is read", async () => {
    const denied = Response.json({ error: "unauthorized" }, { status: 401 });
    botGuard.mockResolvedValueOnce({ id: "req", denied });
    expect(await GET(new Request(`${URL_BASE}?slackId=U12345678`))).toBe(denied);
    expect(readAlertState).not.toHaveBeenCalled();
  });
});

describe("PUT /api/internal/bot/fulfiller-alerts", () => {
  test("turns the switch on for a fulfiller and answers it", async () => {
    const res = await PUT(put({ slackId: "U12345678", on: true }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ fulfiller: true, on: true });
    expect(setAlerts).toHaveBeenCalledWith("U12345678", true);
  });

  test("answers 403 not_fulfiller for a person who is not a fulfiller", async () => {
    setAlerts.mockResolvedValueOnce({ ok: false, code: "not_fulfiller" });
    const res = await PUT(put({ slackId: "U12345678", on: true }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "not_fulfiller" });
  });

  test("refuses an unknown field or a non-boolean switch before anything is written", async () => {
    expect((await PUT(put({ slackId: "U12345678", on: true, extra: 1 }))).status).toBe(400);
    expect((await PUT(put({ slackId: "U12345678", on: "yes" }))).status).toBe(400);
    expect(setAlerts).not.toHaveBeenCalled();
  });

  test("a store that fails answers 503 without detail", async () => {
    setAlerts.mockRejectedValueOnce(new Error("database detail that must not leak"));
    const res = await PUT(put({ slackId: "U12345678", on: false }));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("must not leak");
  });
});
