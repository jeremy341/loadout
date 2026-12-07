import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realAuth from "@/lib/platform/bot/auth";
import * as realFactsData from "@/lib/platform/bot/facts-data";

const ADMIN = "U0123456789";
const OTHER = "U9876543210";
const ORIGINAL_ADMINS = process.env.BOT_ADMIN_SLACK_IDS;
const listFacts = mock(async () => [{ id: "f1", text: "Hack night is Fridays", createdAt: "2026-12-01T00:00:00.000Z" }]);
const addFact = mock(async () => ({ ok: true as const, id: "f1" }) as { ok: true; id: string } | { ok: false; code: "facts_full" });
const removeFact = mock(async () => ({ ok: true as const }) as { ok: true } | { ok: false; code: "not_found" });
const botGuard = mock(async () => ({ id: "req", denied: null as Response | null }));

mock.module("@/lib/platform/bot/auth", () => ({ ...realAuth, botGuard }));
mock.module("@/lib/platform/bot/facts-data", () => ({ ...realFactsData, listFacts, addFact, removeFact }));
afterAll(() => {
  mock.restore();
  if (ORIGINAL_ADMINS === undefined) delete process.env.BOT_ADMIN_SLACK_IDS;
  else process.env.BOT_ADMIN_SLACK_IDS = ORIGINAL_ADMINS;
});

const { GET, POST, DELETE } = await import("./route");
const URL_BASE = "http://localhost/api/internal/bot/facts";
const json = (method: string, body: unknown) => new Request(URL_BASE, { method, body: JSON.stringify(body) });

beforeEach(() => {
  process.env.BOT_ADMIN_SLACK_IDS = ADMIN;
  botGuard.mockResolvedValue({ id: "req", denied: null });
  addFact.mockResolvedValue({ ok: true, id: "f1" });
  removeFact.mockResolvedValue({ ok: true });
  listFacts.mockClear();
  addFact.mockClear();
  removeFact.mockClear();
});

describe("GET /api/internal/bot/facts", () => {
  test("answers the facts with id, text and time", async () => {
    const res = await GET(new Request(URL_BASE));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ facts: [{ id: "f1", text: "Hack night is Fridays", createdAt: "2026-12-01T00:00:00.000Z" }] });
  });
});

describe("POST /api/internal/bot/facts", () => {
  test("adds a fact and answers its id", async () => {
    const res = await POST(json("POST", { adminSlackId: ADMIN, text: "Hack night is Fridays" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, id: "f1" });
    expect(addFact).toHaveBeenCalledWith(ADMIN, "Hack night is Fridays");
  });

  test("answers 409 facts_full when there are 50", async () => {
    addFact.mockResolvedValueOnce({ ok: false, code: "facts_full" });
    const res = await POST(json("POST", { adminSlackId: ADMIN, text: "one more" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "facts_full" });
  });

  test("refuses an unknown field or a bad admin id without writing", async () => {
    expect((await POST(json("POST", { adminSlackId: ADMIN, text: "ok", extra: 1 }))).status).toBe(400);
    expect((await POST(json("POST", { adminSlackId: "C0123456789", text: "ok" }))).status).toBe(400);
    expect(addFact).not.toHaveBeenCalled();
  });

  test("a failed write answers 503 with no detail, so no submitted text leaks", async () => {
    addFact.mockRejectedValueOnce(new Error("could not write 'Secret hack night wording'"));
    const res = await POST(json("POST", { adminSlackId: ADMIN, text: "Secret hack night wording" }));
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("Secret");
  });

  test("refuses a person who is not a bot admin with 403 forbidden, and writes nothing", async () => {
    const res = await POST(json("POST", { adminSlackId: OTHER, text: "Hack night is Fridays" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    expect(addFact).not.toHaveBeenCalled();
  });

  test("answers 503 admin_list_not_configured when no admin list is set, and writes nothing", async () => {
    delete process.env.BOT_ADMIN_SLACK_IDS;
    const res = await POST(json("POST", { adminSlackId: ADMIN, text: "Hack night is Fridays" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "admin_list_not_configured" });
    expect(addFact).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/internal/bot/facts", () => {
  test("removes a fact", async () => {
    const res = await DELETE(json("DELETE", { adminSlackId: ADMIN, id: "f1" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  test("answers 404 not_found for an id that is not there", async () => {
    removeFact.mockResolvedValueOnce({ ok: false, code: "not_found" });
    const res = await DELETE(json("DELETE", { adminSlackId: ADMIN, id: "nope" }));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });

  test("a denied guard answers without reading or writing", async () => {
    botGuard.mockResolvedValueOnce({ id: "req", denied: Response.json({ error: "unauthorized" }, { status: 401 }) });
    expect((await DELETE(json("DELETE", { adminSlackId: ADMIN, id: "f1" }))).status).toBe(401);
    expect(removeFact).not.toHaveBeenCalled();
  });

  test("refuses a person who is not a bot admin with 403, even for an id that is not there", async () => {
    const res = await DELETE(json("DELETE", { adminSlackId: OTHER, id: "nope" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "forbidden" });
    expect(removeFact).not.toHaveBeenCalled();
  });

  test("answers 503 admin_list_not_configured when no admin list is set, and removes nothing", async () => {
    delete process.env.BOT_ADMIN_SLACK_IDS;
    const res = await DELETE(json("DELETE", { adminSlackId: ADMIN, id: "f1" }));
    expect(res.status).toBe(503);
    expect(removeFact).not.toHaveBeenCalled();
  });
});
