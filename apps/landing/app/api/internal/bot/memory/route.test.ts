import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realAuth from "@/lib/platform/bot/auth";
import * as realMemoryData from "@/lib/platform/bot/memory-data";

const PERSON = "U0123456789";
const VIEWER = "U9876543210";
const order: string[] = [];
const memoryFor = mock(async () => ({ optedIn: true, facts: [{ id: "m1", text: "Likes maths", sourceTs: "1765100000.000100", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" }] }));
const recordMemoryView = mock(async () => {
  order.push("audit");
});
const forgetFacts = mock(async () => 3);
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));

mock.module("@/lib/platform/bot/auth", () => ({ ...realAuth, botGuard }));
mock.module("@/lib/platform/bot/memory-data", () => ({ ...realMemoryData, memoryFor, recordMemoryView, forgetFacts }));
afterAll(() => mock.restore());

const { GET, POST, DELETE } = await import("./route");
const URL_BASE = "http://localhost/api/internal/bot/memory";
const read = (query: string) => new Request(`${URL_BASE}${query}`);
const send = (method: string, body: unknown) => new Request(URL_BASE, { method, body: JSON.stringify(body) });

beforeEach(() => {
  order.length = 0;
  botGuard.mockResolvedValue({ id: "req", denied: null });
  memoryFor.mockClear();
  recordMemoryView.mockClear();
  forgetFacts.mockClear();
});

describe("GET /api/internal/bot/memory", () => {
  test("a person reading their own memory gets it with no audit row", async () => {
    const res = await GET(read(`?slackId=${PERSON}&viewerSlackId=${PERSON}`));
    expect(res.status).toBe(200);
    expect((await res.json()).optedIn).toBe(true);
    expect(recordMemoryView).not.toHaveBeenCalled();
  });

  test("someone else without a reason is refused and nothing is read", async () => {
    const res = await GET(read(`?slackId=${PERSON}&viewerSlackId=${VIEWER}`));
    expect(res.status).toBe(400);
    expect(memoryFor).not.toHaveBeenCalled();
  });

  test("someone else with a reason writes the audit row before the facts are read", async () => {
    memoryFor.mockImplementationOnce(async () => {
      order.push("read");
      return { optedIn: false, facts: [] };
    });
    const res = await GET(read(`?slackId=${PERSON}&viewerSlackId=${VIEWER}&reason=Checking%20a%20report`));
    expect(res.status).toBe(200);
    expect(order).toEqual(["audit", "read"]);
    expect(recordMemoryView).toHaveBeenCalledWith(VIEWER, PERSON, "Checking a report");
  });

  test("when the audit row cannot be written the facts are not returned", async () => {
    recordMemoryView.mockRejectedValueOnce(new Error("down"));
    const res = await GET(read(`?slackId=${PERSON}&viewerSlackId=${VIEWER}&reason=Checking`));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "audit_unavailable" });
    expect(memoryFor).not.toHaveBeenCalled();
  });

  test("an unknown query parameter is refused", async () => {
    expect((await GET(read(`?slackId=${PERSON}&viewerSlackId=${PERSON}&all=1`))).status).toBe(400);
  });
});

// The current bot reads with POST so the reason never sits in a URL. GET stays for a bot that has not been updated yet.
describe("POST /api/internal/bot/memory", () => {
  test("someone else with a reason in the body writes the audit row before the facts are read", async () => {
    memoryFor.mockImplementationOnce(async () => {
      order.push("read");
      return { optedIn: false, facts: [] };
    });
    const res = await POST(send("POST", { slackId: PERSON, viewerSlackId: VIEWER, reason: "Checking a report" }));
    expect(res.status).toBe(200);
    expect(order).toEqual(["audit", "read"]);
    expect(recordMemoryView).toHaveBeenCalledWith(VIEWER, PERSON, "Checking a report");
  });

  test("a person reading their own memory gets it with no audit row", async () => {
    const res = await POST(send("POST", { slackId: PERSON, viewerSlackId: PERSON }));
    expect(res.status).toBe(200);
    expect((await res.json()).optedIn).toBe(true);
    expect(recordMemoryView).not.toHaveBeenCalled();
  });

  test("someone else without a reason, or a body that is not JSON, is refused and nothing is read", async () => {
    expect((await POST(send("POST", { slackId: PERSON, viewerSlackId: VIEWER }))).status).toBe(400);
    expect((await POST(new Request(URL_BASE, { method: "POST", body: "not json" }))).status).toBe(400);
    expect(memoryFor).not.toHaveBeenCalled();
  });

  test("when the audit row cannot be written the facts are not returned", async () => {
    recordMemoryView.mockRejectedValueOnce(new Error("down"));
    const res = await POST(send("POST", { slackId: PERSON, viewerSlackId: VIEWER, reason: "Checking" }));
    expect(res.status).toBe(503);
    expect(memoryFor).not.toHaveBeenCalled();
  });

  test("a denied guard answers before anything else", async () => {
    botGuard.mockResolvedValueOnce({ id: "req", denied: new Response(null, { status: 401 }) });
    expect((await POST(send("POST", { slackId: PERSON, viewerSlackId: PERSON }))).status).toBe(401);
    expect(memoryFor).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/internal/bot/memory", () => {
  test("removes one fact by id, or all of them without an id", async () => {
    expect(await (await DELETE(send("DELETE", { slackId: PERSON, id: "m1" }))).json()).toEqual({ ok: true, removed: 3 });
    expect(forgetFacts).toHaveBeenLastCalledWith(PERSON, "m1");
    await DELETE(send("DELETE", { slackId: PERSON }));
    expect(forgetFacts).toHaveBeenLastCalledWith(PERSON, null);
  });

  test("a failed delete answers 503 without detail", async () => {
    forgetFacts.mockRejectedValueOnce(new Error(`row ${PERSON} failed`));
    const res = await DELETE(send("DELETE", { slackId: PERSON }));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain(PERSON);
  });
});
