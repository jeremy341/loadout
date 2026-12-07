import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realAuth from "@/lib/platform/bot/auth";
import * as realTickets from "@/lib/platform/bot/tickets-data";

const asked: string[] = [];
const similar = mock(async (text: string) => { asked.push(text); return null; });
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));
mock.module("@/lib/platform/bot/auth", () => ({ ...realAuth, botGuard }));
mock.module("@/lib/platform/bot/tickets-data", () => ({ ...realTickets, similar }));
afterAll(() => mock.restore());

const { GET, POST } = await import("./route");

const URL_BASE = "http://localhost/api/internal/bot/tickets/similar";
const post = (body: string) => new Request(URL_BASE, { method: "POST", body });
const json = (body: unknown) => post(JSON.stringify(body));

describe("POST /api/internal/bot/tickets/similar", () => {
  test("looks the text up from the body, so it is never in a URL", async () => {
    const res = await POST(json({ text: "  my login fails " }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ticket: null });
    expect(asked.at(-1)).toBe("my login fails");
  });

  test("refuses bad JSON, unknown fields, a missing or too long text and an oversized body", async () => {
    const before = asked.length;
    expect((await POST(post("not json"))).status).toBe(400);
    expect((await POST(json({ text: "x", extra: 1 }))).status).toBe(400);
    expect((await POST(json({}))).status).toBe(400);
    expect((await POST(json({ text: "x".repeat(4001) }))).status).toBe(400);
    expect((await POST(json({ text: "x".repeat(realAuth.MAX_BODY_CHARS) }))).status).toBe(400);
    expect(asked.length).toBe(before);
  });

  test("a denied guard answers without looking anything up", async () => {
    const before = asked.length;
    botGuard.mockResolvedValueOnce({ id: "req", denied: Response.json({ error: "unauthorized" }, { status: 401 }) });
    expect((await POST(json({ text: "my login fails" }))).status).toBe(401);
    expect(asked.length).toBe(before);
  });

  test("the older GET lookup keeps working", async () => {
    const res = await GET(new Request(`${URL_BASE}?text=my%20login%20fails`));
    expect(res.status).toBe(200);
    expect(asked.at(-1)).toBe("my login fails");
  });
});
