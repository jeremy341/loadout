import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realAuth from "@/lib/platform/bot/auth";
import * as realAuditData from "@/lib/platform/bot/audit-data";

const written: unknown[] = [];
const recordBotAudit = mock(async (input: unknown) => { written.push(input); });
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));
mock.module("@/lib/platform/bot/auth", () => ({ ...realAuth, botGuard }));
mock.module("@/lib/platform/bot/audit-data", () => ({ ...realAuditData, recordBotAudit }));
afterAll(() => mock.restore());

const { POST } = await import("./route");

const URL_BASE = "http://localhost/api/internal/bot/audit";
const post = (body: string) => new Request(URL_BASE, { method: "POST", body });
const valid = {
  actorSlackId: "U0123456789",
  actorKind: "staff",
  action: "helper_removed",
  targetSlackId: "U9876543210",
  result: "ok",
  reason: "Removed from the helper list",
};

describe("POST /api/internal/bot/audit", () => {
  test("records one audit row and answers { ok: true }", async () => {
    const before = written.length;
    const res = await POST(post(JSON.stringify(valid)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(written.length).toBe(before + 1);
    expect(written.at(-1)).toEqual({ actorSlackId: "U0123456789", actorKind: "staff", action: "helper_removed", targetSlackId: "U9876543210", result: "ok", reason: "Removed from the helper list" });
  });

  test("refuses bad JSON, unknown actions, bad ids, long reasons and an oversized body, and records nothing", async () => {
    const before = written.length;
    expect((await POST(post("not json"))).status).toBe(400);
    expect((await POST(post(JSON.stringify({ ...valid, action: "ticket_closed" })))).status).toBe(400);
    expect((await POST(post(JSON.stringify({ ...valid, actorSlackId: "nobody" })))).status).toBe(400);
    expect((await POST(post(JSON.stringify({ ...valid, reason: "x".repeat(201) })))).status).toBe(400);
    expect((await POST(post(JSON.stringify({ ...valid, text: "message text" })))).status).toBe(400);
    expect((await POST(post(JSON.stringify({ ...valid, reason: "x".repeat(realAuth.MAX_BODY_CHARS) })))).status).toBe(400);
    expect(written.length).toBe(before);
  });

  test("answers 400 with the shared invalid_request shape for a refused body", async () => {
    const res = await POST(post(JSON.stringify({ ...valid, result: "failed" })));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; message: string };
    expect(body.error).toBe("invalid_request");
    expect(typeof body.message).toBe("string");
  });

  test("a failed write answers 503 with no detail, so the bot knows the row was not stored", async () => {
    recordBotAudit.mockRejectedValueOnce(new Error("connection reset by peer"));
    const res = await POST(post(JSON.stringify(valid)));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "audit_unavailable" });
  });

  test("a denied guard answers without reading or writing anything", async () => {
    const before = written.length;
    botGuard.mockResolvedValueOnce({ id: "req", denied: Response.json({ error: "unauthorized" }, { status: 401 }) });
    expect((await POST(post(JSON.stringify(valid)))).status).toBe(401);
    expect(written.length).toBe(before);
  });
});
