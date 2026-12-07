import { describe, expect, test } from "bun:test";
import { parseOptOut, parseStyleDelete, parseStylePut, STYLE_NOTES_MAX, STYLE_ROW_ID, styleClearAuditRow, styleView } from "./style";

const PERSON = "U0123456789";
const ADMIN = "U9876543210";

describe("parseStylePut", () => {
  test("keeps trimmed notes up to 1500 characters", () => {
    expect(parseStylePut({ notes: "  Keep it short and warm.  " })).toEqual({ ok: true, value: "Keep it short and warm." });
    expect(parseStylePut({ notes: "x".repeat(STYLE_NOTES_MAX) }).ok).toBe(true);
  });

  test("refuses blank notes, notes over 1500 characters and unknown fields", () => {
    expect(parseStylePut({ notes: "   " }).ok).toBe(false);
    expect(parseStylePut({ notes: "x".repeat(STYLE_NOTES_MAX + 1) }).ok).toBe(false);
    expect(parseStylePut({ notes: "ok", adminSlackId: ADMIN }).ok).toBe(false);
  });

  test("scrubs anything that names a person before it is stored", () => {
    expect(parseStylePut({ notes: "Ask Alex Smith about links, email alex@example.com" })).toEqual({
      ok: true,
      value: "Ask [name] about links, email [email]",
    });
  });
});

describe("parseStyleDelete and parseOptOut", () => {
  test("a clear names an admin person", () => {
    expect(parseStyleDelete({ adminSlackId: ADMIN })).toEqual({ ok: true, value: ADMIN });
    expect(parseStyleDelete({ adminSlackId: "C0123456789" }).ok).toBe(false);
    expect(parseStyleDelete({ adminSlackId: ADMIN, notes: "x" }).ok).toBe(false);
  });

  test("an opt-out takes a person and a boolean", () => {
    expect(parseOptOut({ slackId: PERSON, optedOut: true })).toEqual({ ok: true, value: { slackId: PERSON, optedOut: true } });
    expect(parseOptOut({ slackId: PERSON, optedOut: 1 }).ok).toBe(false);
    expect(parseOptOut({ slackId: "C0123456789", optedOut: true }).ok).toBe(false);
  });
});

describe("styleView and the audit row", () => {
  test("a missing row reads as no notes", () => {
    expect(styleView(null)).toEqual({ notes: null, updatedAt: null });
  });

  test("a stored row shows its notes and time", () => {
    const at = new Date("2026-12-07T09:00:00.000Z");
    expect(styleView({ notes: "Be kind", updatedAt: at })).toEqual({ notes: "Be kind", updatedAt: "2026-12-07T09:00:00.000Z" });
  });

  test("the clear audit row names the admin and the fixed row, not the notes", () => {
    expect(STYLE_ROW_ID).toBe("channel");
    const row = styleClearAuditRow(ADMIN);
    expect(row).toMatchObject({ actorId: `slack:${ADMIN}`, action: "bot.style.clear", targetType: "bot_style", targetId: "channel" });
  });
});
