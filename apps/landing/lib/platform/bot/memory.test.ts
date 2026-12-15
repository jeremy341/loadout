import { describe, expect, test } from "bun:test";
import {
  MEMORY_RETENTION_DAYS,
  memoryFactView,
  memoryViewAuditRow,
  parseConsent,
  parseMemoryDelete,
  parseMemoryRead,
  parseMemoryReadBody,
} from "./memory";
import { storedText } from "./stored-text";

const TS = "1765100000.000100";
const PERSON = "U0123456789";
const VIEWER = "U9876543210";
const url = (query: string) => new URL(`http://localhost/api/internal/bot/memory${query}`);

describe("parseMemoryRead", () => {
  test("a person reading their own memory needs no reason", () => {
    expect(parseMemoryRead(url(`?slackId=${PERSON}&viewerSlackId=${PERSON}`))).toEqual({
      ok: true,
      value: { slackId: PERSON, viewerSlackId: PERSON, reason: null },
    });
  });

  test("someone else reading it must give a reason", () => {
    expect(parseMemoryRead(url(`?slackId=${PERSON}&viewerSlackId=${VIEWER}`)).ok).toBe(false);
    expect(parseMemoryRead(url(`?slackId=${PERSON}&viewerSlackId=${VIEWER}&reason=%20%20`)).ok).toBe(false);
    const ok = parseMemoryRead(url(`?slackId=${PERSON}&viewerSlackId=${VIEWER}&reason=Staff%20check`));
    expect(ok).toEqual({ ok: true, value: { slackId: PERSON, viewerSlackId: VIEWER, reason: "Staff check" } });
  });

  test("refuses a reason over 200 characters", () => {
    expect(parseMemoryRead(url(`?slackId=${PERSON}&viewerSlackId=${VIEWER}&reason=${"x".repeat(201)}`)).ok).toBe(false);
  });

  test("refuses unknown query keys, a channel id where a person belongs, and a missing viewer", () => {
    expect(parseMemoryRead(url(`?slackId=${PERSON}&viewerSlackId=${PERSON}&limit=5`)).ok).toBe(false);
    expect(parseMemoryRead(url(`?slackId=C0123456789&viewerSlackId=${PERSON}`)).ok).toBe(false);
    expect(parseMemoryRead(url(`?slackId=${PERSON}`)).ok).toBe(false);
  });
});

describe("parseMemoryReadBody", () => {
  test("the same rules as the query, read from a JSON body", () => {
    expect(parseMemoryReadBody({ slackId: PERSON, viewerSlackId: PERSON })).toEqual({
      ok: true,
      value: { slackId: PERSON, viewerSlackId: PERSON, reason: null },
    });
    expect(parseMemoryReadBody({ slackId: PERSON, viewerSlackId: VIEWER, reason: " Staff check " })).toEqual({
      ok: true,
      value: { slackId: PERSON, viewerSlackId: VIEWER, reason: "Staff check" },
    });
    expect(parseMemoryReadBody({ slackId: PERSON, viewerSlackId: VIEWER }).ok).toBe(false);
    expect(parseMemoryReadBody({ slackId: PERSON, viewerSlackId: VIEWER, reason: "  " }).ok).toBe(false);
    expect(parseMemoryReadBody({ slackId: PERSON, viewerSlackId: VIEWER, reason: "x".repeat(201) }).ok).toBe(false);
  });

  test("refuses unknown fields, a reason that is not text, and a body that is not an object", () => {
    expect(parseMemoryReadBody({ slackId: PERSON, viewerSlackId: PERSON, limit: 5 }).ok).toBe(false);
    expect(parseMemoryReadBody({ slackId: PERSON, viewerSlackId: VIEWER, reason: 7 }).ok).toBe(false);
    expect(parseMemoryReadBody({ slackId: "C0123456789", viewerSlackId: PERSON }).ok).toBe(false);
    expect(parseMemoryReadBody([PERSON]).ok).toBe(false);
  });
});

describe("parseMemoryDelete and parseConsent", () => {
  test("delete takes a person and an optional id", () => {
    expect(parseMemoryDelete({ slackId: PERSON })).toEqual({ ok: true, value: { slackId: PERSON, id: null } });
    expect(parseMemoryDelete({ slackId: PERSON, id: "clx1" })).toEqual({ ok: true, value: { slackId: PERSON, id: "clx1" } });
    expect(parseMemoryDelete({ slackId: PERSON, id: "bad id" }).ok).toBe(false);
    expect(parseMemoryDelete({ slackId: PERSON, all: true }).ok).toBe(false);
  });

  test("opt-out requires an explicit false", () => {
    expect(parseConsent({ slackId: PERSON, optedIn: false })).toEqual({ ok: true, value: { slackId: PERSON, optedIn: false } });
    expect(parseConsent({ slackId: PERSON, optedIn: "yes" }).ok).toBe(false);
  });
});

describe("storage rules", () => {
  test("facts expire 180 days after they were last updated", () => {
    expect(MEMORY_RETENTION_DAYS).toBe(180);
  });

  test("storedText scrubs and caps the text at the given length", () => {
    expect(storedText("Email me at kid@example.com", 300)).toBe("Email me at [email]");
    expect(Array.from(storedText("a".repeat(400), 300))).toHaveLength(300);
  });

  test("the view never shows a row's fields beyond the contract", () => {
    const view = memoryFactView({
      id: "m1",
      text: "t",
      sourceTs: TS,
      createdAt: new Date("2026-12-01T00:00:00.000Z"),
      updatedAt: new Date("2026-12-02T00:00:00.000Z"),
    });
    expect(Object.keys(view).sort()).toEqual(["createdAt", "id", "sourceTs", "text", "updatedAt"]);
  });

  test("the view audit row holds ids and the reason, never the facts", () => {
    const row = memoryViewAuditRow(VIEWER, PERSON, "Checking a report");
    expect(row).toMatchObject({ actorId: `slack:${VIEWER}`, action: "bot.memory.view", targetType: "slack_user", targetId: PERSON, reason: "Checking a report" });
    expect(row.after).toBeUndefined();
  });
});
