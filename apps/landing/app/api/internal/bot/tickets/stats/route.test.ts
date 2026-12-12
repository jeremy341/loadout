import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realAuth from "@/lib/platform/bot/auth";
import * as realTickets from "@/lib/platform/bot/tickets-data";

const STATS = { total: 10, open: 3, resolved: 7, asOf: "2026-12-07T09:00:00.000Z" };
const ticketStats = mock(async () => STATS);
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));
mock.module("@/lib/platform/bot/auth", () => ({ ...realAuth, botGuard }));
mock.module("@/lib/platform/bot/tickets-data", () => ({ ...realTickets, ticketStats }));
afterAll(() => mock.restore());

const { GET } = await import("./route");

const URL_BASE = "http://localhost/api/internal/bot/tickets/stats";

describe("GET /api/internal/bot/tickets/stats", () => {
  test("answers exactly total, open, resolved and an ISO asOf", async () => {
    const res = await GET(new Request(URL_BASE));
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["asOf", "open", "resolved", "total"]);
    expect(body).toEqual(STATS);
    expect<unknown>(new Date(body.asOf as string).toISOString()).toBe(body.asOf);
  });

  test("a failed read answers 503 with no numbers and no error text", async () => {
    ticketStats.mockRejectedValueOnce(new Error("relation \"Ticket\" is locked: 42 rows"));
    const res = await GET(new Request(URL_BASE));
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "stats_unavailable" });
    expect(text).not.toMatch(/\d/);
  });

  test("a denied guard answers without reading the tickets", async () => {
    const before = ticketStats.mock.calls.length;
    botGuard.mockResolvedValueOnce({ id: "req", denied: Response.json({ error: "unauthorized" }, { status: 401 }) });
    expect((await GET(new Request(URL_BASE))).status).toBe(401);
    expect(ticketStats.mock.calls.length).toBe(before);
  });
});
