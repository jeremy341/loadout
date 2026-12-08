import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realAuth from "@/lib/platform/bot/auth";
import * as realQaData from "@/lib/platform/bot/qa-data";

const asked: string[] = [];
const getQa = mock(async (question: string) => { asked.push(question); return null; });
const putQa = mock(async (input: { question: string }) => { asked.push(input.question); return null; });
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));
mock.module("@/lib/platform/bot/auth", () => ({ ...realAuth, botGuard }));
mock.module("@/lib/platform/bot/qa-data", () => ({ ...realQaData, getQa, putQa }));
afterAll(() => mock.restore());

const { GET, POST, PUT } = await import("./route");

const post = (body: unknown) => new Request("http://localhost/api/internal/bot/qa", { method: "POST", body: JSON.stringify(body) });

describe("POST /api/internal/bot/qa", () => {
  test("looks the question up from the body, so it is never in a URL", async () => {
    const res = await POST(post({ question: "what is ore" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ qa: null });
    expect(asked.at(-1)).toBe("what is ore");
  });

  test("refuses unknown fields, a missing question and a too long one", async () => {
    expect((await POST(post({ question: "x", extra: 1 }))).status).toBe(400);
    expect((await POST(post({}))).status).toBe(400);
    expect((await POST(post({ question: "x".repeat(501) }))).status).toBe(400);
  });

  test("a denied guard answers without reading the body", async () => {
    botGuard.mockResolvedValueOnce({ id: "req", denied: Response.json({ error: "unauthorized" }, { status: 401 }) });
    expect((await POST(post({ question: "what is ore" }))).status).toBe(401);
  });

  test("the older GET lookup keeps working", async () => {
    const res = await GET(new Request("http://localhost/api/internal/bot/qa?q=what%20is%20ore"));
    expect(res.status).toBe(200);
    expect(asked.at(-1)).toBe("what is ore");
  });

  test("PUT refuses a question that is only personal data", async () => {
    const res = await PUT(new Request("http://localhost/api/internal/bot/qa", { method: "PUT", body: JSON.stringify({ question: "<@U123456789>", answer: "x", links: [] }) }));
    expect(res.status).toBe(400);
    expect(putQa).not.toHaveBeenCalled();
  });
});
