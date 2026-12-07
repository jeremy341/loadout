import { describe, expect, test } from "bun:test";
import { auditRowOf, BOT_AUDIT_REASON_MAX, parseBotAudit } from "./audit";

const STAFF = "U0123456789";
const PERSON = "U0123456780";
const HELPER = "U9876543210";

const base = {
  actorSlackId: STAFF,
  actorKind: "staff",
  action: "helper_added",
  targetSlackId: HELPER,
  result: "ok",
  reason: "Added as a helper in Slack",
};

const accepted = (body: unknown) => {
  const parsed = parseBotAudit(body);
  if (!parsed.ok) throw new Error(`expected accepted, got: ${parsed.message}`);
  return parsed.value;
};

describe("parseBotAudit", () => {
  test("accepts a staff helper change with its target and reason", () => {
    expect(accepted(base)).toEqual({
      actorSlackId: STAFF,
      actorKind: "staff",
      action: "helper_added",
      targetSlackId: HELPER,
      result: "ok",
      reason: "Added as a helper in Slack",
    });
  });

  test("accepts a system message deletion with no target and no reason", () => {
    const value = accepted({ actorSlackId: STAFF, actorKind: "system", action: "bot_message_deleted", result: "ok" });
    expect(value.targetSlackId).toBeNull();
    expect(value.reason).toBeNull();
  });

  test("accepts a refused community fact change, which names no person", () => {
    for (const action of ["fact_added", "fact_removed"]) {
      expect(accepted({ actorSlackId: STAFF, actorKind: "staff", action, result: "denied", reason: "not_admin" }).targetSlackId).toBeNull();
    }
  });

  test("accepts a style training start or stop, and a refused one, which names no person", () => {
    for (const action of ["training_started", "training_stopped"]) {
      expect(accepted({ actorSlackId: STAFF, actorKind: "staff", action, result: "ok" }).targetSlackId).toBeNull();
      expect(accepted({ actorSlackId: STAFF, actorKind: "staff", action, result: "denied", reason: "wrong_channel" }).result).toBe("denied");
    }
  });

  test("accepts a memory lookup or purge, refused or done, and names the person it was about", () => {
    expect(accepted({ actorSlackId: STAFF, actorKind: "staff", action: "memory_lookup", targetSlackId: PERSON, result: "denied", reason: "not_admin" }).targetSlackId).toBe(PERSON);
    expect(accepted({ actorSlackId: STAFF, actorKind: "staff", action: "memory_purged", targetSlackId: PERSON, result: "ok", reason: "asked by the owner" }).result).toBe("ok");
  });

  test("accepts a refused or failed delete of a channel summary, which names no person", () => {
    expect(accepted({ actorSlackId: STAFF, actorKind: "staff", action: "summaries_deleted", result: "denied", reason: "forbidden" }).targetSlackId).toBeNull();
    expect(accepted({ actorSlackId: STAFF, actorKind: "staff", action: "summaries_deleted", result: "error", reason: "server_error" }).result).toBe("error");
  });

  test("blank or null optional fields become null", () => {
    expect(accepted({ ...base, reason: "   " }).reason).toBeNull();
    expect(accepted({ ...base, reason: null }).reason).toBeNull();
  });

  test("the reason may be up to 200 characters, counting an emoji once", () => {
    expect(accepted({ ...base, reason: "x".repeat(BOT_AUDIT_REASON_MAX) }).reason).toBe("x".repeat(BOT_AUDIT_REASON_MAX));
    expect(accepted({ ...base, reason: "😀".repeat(BOT_AUDIT_REASON_MAX) }).reason).toBe("😀".repeat(BOT_AUDIT_REASON_MAX));
    expect(parseBotAudit({ ...base, reason: "x".repeat(BOT_AUDIT_REASON_MAX + 1) }).ok).toBe(false);
  });

});

describe("parseBotAudit refusals", () => {
  test("refuses unknown fields, so message text can never ride along", () => {
    const withText = parseBotAudit({ ...base, text: "please delete this" });
    expect(withText.ok).toBe(false);
    if (!withText.ok) expect(withText.message).toContain("unknown field");
  });

  test("refuses an action outside the list", () => {
    expect(parseBotAudit({ ...base, action: "ticket_closed" }).ok).toBe(false);
    expect(parseBotAudit({ ...base, action: "bot.audit.helper_added" }).ok).toBe(false);
  });

  test("refuses an actor kind or result outside the list", () => {
    expect(parseBotAudit({ ...base, actorKind: "admin" }).ok).toBe(false);
    expect(parseBotAudit({ ...base, result: "failed" }).ok).toBe(false);
    expect(parseBotAudit({ ...base, result: "OK" }).ok).toBe(false);
  });

  test("accepts denied and error results", () => {
    expect(accepted({ ...base, result: "denied" }).result).toBe("denied");
    expect(accepted({ ...base, result: "error" }).result).toBe("error");
  });

  test("refuses a missing or malformed actor id", () => {
    const withoutActor: Record<string, unknown> = { ...base };
    delete withoutActor.actorSlackId;
    expect(parseBotAudit(withoutActor).ok).toBe(false);
    expect(parseBotAudit({ ...base, actorSlackId: "not-an-id" }).ok).toBe(false);
    expect(parseBotAudit({ ...base, actorSlackId: 42 }).ok).toBe(false);
  });

  test("a helper target must be a person's id, not a channel or bot id", () => {
    expect(parseBotAudit({ ...base, targetSlackId: "C0123456789" }).ok).toBe(false);
    expect(parseBotAudit({ ...base, targetSlackId: "B0123456789" }).ok).toBe(false);
  });

  test("a message deletion target only needs to be a Slack id", () => {
    expect(accepted({ ...base, action: "bot_message_deleted", targetSlackId: "C0123456789" }).targetSlackId).toBe("C0123456789");
  });

  test("an explicit null target is refused, not treated as absent", () => {
    expect(parseBotAudit({ ...base, targetSlackId: null }).ok).toBe(false);
  });

  test("the body must be a JSON object", () => {
    expect(parseBotAudit(null).ok).toBe(false);
    expect(parseBotAudit([base]).ok).toBe(false);
    expect(parseBotAudit("helper_added").ok).toBe(false);
  });
});

describe("auditRowOf", () => {
  test("writes a bot.audit action under the actor's slack id, with the result and actor kind in after", () => {
    const row = auditRowOf(accepted(base));
    expect(row).toEqual({
      actorId: `slack:${STAFF}`,
      action: "bot.audit.helper_added",
      targetType: "slack_user",
      targetId: HELPER,
      reason: "Added as a helper in Slack",
      after: { actorKind: "staff", result: "ok" },
    });
  });

  test("an absent target is stored as the fixed placeholder, and a missing reason as the usual note", () => {
    const row = auditRowOf(accepted({ actorSlackId: STAFF, actorKind: "system", action: "bot_message_deleted", result: "error" }));
    expect(row.targetId).toBe("none");
    expect(row.reason).toBe("(no note)");
    expect(row.action).toBe("bot.audit.bot_message_deleted");
    expect(row.after).toEqual({ actorKind: "system", result: "error" });
  });

  test("the row carries only the fixed fields, never any text from the message", () => {
    const row = auditRowOf(accepted(base));
    expect(Object.keys(row).sort()).toEqual(["action", "actorId", "after", "reason", "targetId", "targetType"]);
    expect(Object.keys(row.after as object).sort()).toEqual(["actorKind", "result"]);
  });
});
