import { describe, expect, test } from "bun:test";
import { FACT_TEXT_MAX, FACTS_MAX, factAuditRow, factView, parseFactAdd, parseFactRemove } from "./facts";

const ADMIN = "U0123456789";

describe("parseFactAdd", () => {
  test("keeps the admin id and the trimmed text", () => {
    const out = parseFactAdd({ adminSlackId: ADMIN, text: "  The hack night is on Fridays.  " });
    expect(out).toEqual({ ok: true, value: { adminSlackId: ADMIN, text: "The hack night is on Fridays." } });
  });

  test("refuses a blank text, a text over 300 characters and an unknown field", () => {
    expect(parseFactAdd({ adminSlackId: ADMIN, text: "   " }).ok).toBe(false);
    expect(parseFactAdd({ adminSlackId: ADMIN, text: "x".repeat(FACT_TEXT_MAX + 1) }).ok).toBe(false);
    expect(parseFactAdd({ adminSlackId: ADMIN, text: "ok", extra: 1 }).ok).toBe(false);
  });

  test("accepts exactly 300 characters and counts an emoji once", () => {
    expect(parseFactAdd({ adminSlackId: ADMIN, text: "x".repeat(FACT_TEXT_MAX) }).ok).toBe(true);
    expect(parseFactAdd({ adminSlackId: ADMIN, text: "🙂".repeat(FACT_TEXT_MAX) }).ok).toBe(true);
  });

  test("refuses an admin id that is not a person's Slack id", () => {
    expect(parseFactAdd({ adminSlackId: "C0123456789", text: "ok" }).ok).toBe(false);
    expect(parseFactAdd({ adminSlackId: "nobody", text: "ok" }).ok).toBe(false);
  });
});

describe("parseFactRemove", () => {
  test("needs an admin id and a route id", () => {
    expect(parseFactRemove({ adminSlackId: ADMIN, id: "clx123abc" })).toEqual({ ok: true, value: { adminSlackId: ADMIN, id: "clx123abc" } });
    expect(parseFactRemove({ adminSlackId: ADMIN, id: "bad id!" }).ok).toBe(false);
    expect(parseFactRemove({ adminSlackId: ADMIN }).ok).toBe(false);
    expect(parseFactRemove({ adminSlackId: ADMIN, id: "clx1", text: "x" }).ok).toBe(false);
  });
});

describe("factView and the cap", () => {
  test("shows id, text and an ISO creation time", () => {
    const view = factView({ id: "f1", text: "Hi", createdAt: new Date("2026-12-07T10:00:00.000Z") });
    expect(view).toEqual({ id: "f1", text: "Hi", createdAt: "2026-12-07T10:00:00.000Z" });
  });

  test("the community cap is 50 facts", () => {
    expect(FACTS_MAX).toBe(50);
  });
});

describe("factAuditRow", () => {
  test("names the admin and the fact id, and never holds the text", () => {
    const row = factAuditRow("add", ADMIN, "f1");
    expect(row.actorId).toBe(`slack:${ADMIN}`);
    expect(row.action).toBe("bot.fact.add");
    expect(row.targetType).toBe("bot_fact");
    expect(row.targetId).toBe("f1");
    expect(JSON.stringify(row)).not.toContain("hack night");
  });

  test("a removal uses its own action", () => {
    expect(factAuditRow("remove", ADMIN, "f1").action).toBe("bot.fact.remove");
  });
});
