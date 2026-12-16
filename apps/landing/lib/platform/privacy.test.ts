import { describe, expect, test } from "bun:test";
import { join } from "path";
import {
  canCancelErasure,
  canRequestErasure,
  ERASURE_ANONYMIZED_MODELS,
  ERASURE_DELAY_DAYS,
  erasureGraceDays,
  erasureJobEnabled,
  isErasureEligible,
  ERASURE_KEPT_MODELS,
  ERASURE_REMOVED_MODELS,
  ERASURE_SLACK_ID_MODELS,
  erasureScheduledFor,
  exportEnvelope,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  planErasure,
  toExportJson,
} from "./privacy";

const SCHEMA = join(import.meta.dir, "..", "..", "prisma", "schema.prisma");

// Splits the schema into model name -> body lines.
async function modelBodies(): Promise<Map<string, string[]>> {
  const text = (await Bun.file(SCHEMA).text()).replace(/\r/g, "");
  const out = new Map<string, string[]>();
  for (const chunk of text.split(/^model /m).slice(1)) {
    const name = chunk.split(/\s/)[0];
    const body = chunk.split("\n}")[0].split("\n").slice(1);
    out.set(name, body);
  }
  return out;
}

// Plain text columns that hold a person id, with no foreign key.
const PERSON_ID_COLUMN = /^\s+(personId|actorId|bannedById|liftedById|proposedById|decidedById|reviewerId|invitedById|authorId|fulfillerId|addedById|assignedTo|claimedBy|firstPassBy|heldBy|triageBy)\s+String/;

const NOW = new Date("2026-11-18T09:00:00.000Z");

describe("erasureScheduledFor", () => {
  test("defaults to fourteen days and accepts a configured positive whole day count", () => {
    expect(ERASURE_DELAY_DAYS).toBe(14);
    expect(erasureGraceDays({})).toBe(14);
    expect(erasureGraceDays({ LOADOUT_ERASURE_GRACE_DAYS: "21" })).toBe(21);
    expect(erasureGraceDays({ LOADOUT_ERASURE_GRACE_DAYS: "0" })).toBe(14);
    expect(erasureGraceDays({ LOADOUT_ERASURE_GRACE_DAYS: "bad" })).toBe(14);
    expect(erasureScheduledFor(NOW).toISOString()).toBe("2026-12-02T09:00:00.000Z");
    expect(erasureScheduledFor(NOW, 3).toISOString()).toBe("2026-11-21T09:00:00.000Z");
  });
});

describe("erasureJobEnabled", () => {
  test("is on only for exactly 1", () => {
    expect(erasureJobEnabled({})).toBe(false);
    expect(erasureJobEnabled({ LOADOUT_ERASURE_JOB_ENABLED: "true" })).toBe(false);
    expect(erasureJobEnabled({ LOADOUT_ERASURE_JOB_ENABLED: "1" })).toBe(true);
  });
});

describe("isErasureEligible", () => {
  test("waits for both the stored schedule and the currently configured grace period", () => {
    const request = { status: "requested", requestedAt: new Date("2026-11-25T09:00:00.000Z"), scheduledFor: new Date("2026-12-02T09:00:00.000Z") };
    expect(isErasureEligible(request, new Date("2026-12-08T08:59:59.999Z"), 14)).toBe(false);
    expect(isErasureEligible(request, new Date("2026-12-09T09:00:00.000Z"), 14)).toBe(true);
    expect(isErasureEligible({ ...request, status: "cancelled" }, new Date("2026-12-09T09:00:00.000Z"), 14)).toBe(false);
  });
});

describe("canRequestErasure and canCancelErasure", () => {
  test("a second request is refused while one is open", () => {
    expect(canRequestErasure([])).toBe(true);
    expect(canRequestErasure(["cancelled", "done"])).toBe(true);
    expect(canRequestErasure(["requested"])).toBe(false);
  });

  test("only an open request can be cancelled", () => {
    expect(canCancelErasure("requested")).toBe(true);
    expect(canCancelErasure("cancelled")).toBe(false);
    expect(canCancelErasure("done")).toBe(false);
    expect(canCancelErasure(null)).toBe(false);
    expect(canCancelErasure(undefined)).toBe(false);
  });
});

describe("planErasure", () => {
  test("removes participant form submissions", () => {
    expect(ERASURE_REMOVED_MODELS).toContain("FormSubmission");
  });

  test("names the person, the removed and kept lists, and that keys are revoked", () => {
    const plan = planErasure("c123");
    expect(plan.personId).toBe("c123");
    expect(plan.revokesKeys).toBe(true);
    expect(plan.removed).toContain("Project");
    expect(plan.removed).not.toContain("LedgerEntry");
    expect(plan.kept).toContain("LedgerEntry");
    expect(plan.anonymized).toContain("LedgerEntry");
    expect(plan.kept).toContain("AuditEvent");
    expect(plan.removedBySlackId).toEqual(ERASURE_SLACK_ID_MODELS);
  });

  test("the bot's Slack-keyed models are listed, and only those", async () => {
    const bodies = await modelBodies();
    for (const name of ERASURE_SLACK_ID_MODELS) expect(bodies.has(name)).toBe(true);
    expect([...ERASURE_SLACK_ID_MODELS].sort()).toEqual(["BotMemoryConsent", "BotMemoryFact", "BotStyleOptOut"]);
    const claimed = new Set([...ERASURE_REMOVED_MODELS, ...ERASURE_KEPT_MODELS]);
    expect(ERASURE_SLACK_ID_MODELS.filter((m) => claimed.has(m))).toEqual([]);
  });

  test("no model is both removed and kept", () => {
    const removed = new Set(ERASURE_REMOVED_MODELS);
    expect(ERASURE_KEPT_MODELS.filter((m) => removed.has(m))).toEqual([]);
  });

  test("accounting rows remain and their person references are anonymized", () => {
    const plan = planErasure("c123");
    for (const name of ["LedgerEntry", "ShopOrder", "ShopOrderLine", "OrderStatusEvent"]) {
      expect(plan.removed).not.toContain(name);
      expect(plan.kept).toContain(name);
    }
    expect(plan.anonymized).toContain("ShopOrder");
  });

  test("custom order rows are retained and their request details are anonymized", () => {
    const plan = planErasure("c123");
    for (const name of ["CustomOrder", "CustomOrderQuote", "CustomOrderAcceptance", "CustomOrderEvent"]) {
      expect(plan.removed).not.toContain(name);
      expect(plan.kept).toContain(name);
    }
    for (const name of ["CustomOrder", "CustomOrderQuote", "CustomOrderEvent"]) expect(plan.anonymized).toContain(name);
  });

  test("every listed model exists in the schema", async () => {
    const bodies = await modelBodies();
    for (const name of [...ERASURE_REMOVED_MODELS, ...ERASURE_KEPT_MODELS, ...ERASURE_ANONYMIZED_MODELS]) {
      expect(bodies.has(name)).toBe(true);
    }
  });

  test("every model that holds a plain person id is listed as removed or kept", async () => {
    const bodies = await modelBodies();
    const removed = new Set(ERASURE_REMOVED_MODELS);
    const kept = new Set(ERASURE_KEPT_MODELS);
    const unlisted: string[] = [];
    for (const [name, body] of bodies) {
      if (!body.some((line) => PERSON_ID_COLUMN.test(line))) continue;
      if (!removed.has(name) && !kept.has(name)) unlisted.push(name);
    }
    expect(unlisted).toEqual([]);
  });

  test("every model with a direct Person relation is classified", async () => {
    const bodies = await modelBodies();
    const removed = new Set(ERASURE_REMOVED_MODELS);
    const kept = new Set(ERASURE_KEPT_MODELS);
    const unlisted = [...bodies.entries()]
      .filter(([, body]) => body.some((line) => /^\s+\w+\s+Person\b.*@relation/.test(line)))
      .map(([name]) => name)
      .filter((name) => !removed.has(name) && !kept.has(name));
    expect(unlisted).toEqual([]);
    expect(ERASURE_ANONYMIZED_MODELS.filter((name) => !kept.has(name))).toEqual([]);
  });

  test("the kept list only names models that exist", async () => {
    const bodies = await modelBodies();
    for (const name of ERASURE_KEPT_MODELS) expect(bodies.has(name)).toBe(true);
    for (const name of ERASURE_REMOVED_MODELS) expect(bodies.has(name)).toBe(true);
  });
});

describe("toExportJson", () => {
  test("Dates become ISO strings, invalid dates null, undefined keys dropped, bigint a number", () => {
    const out = toExportJson({
      when: new Date("2026-11-18T09:00:00.000Z"),
      bad: new Date("nope"),
      gone: undefined,
      nested: [{ at: new Date("2026-01-01T00:00:00.000Z"), n: BigInt(7) }],
      nothing: null,
    });
    expect(out).toEqual({
      when: "2026-11-18T09:00:00.000Z",
      bad: null,
      nested: [{ at: "2026-01-01T00:00:00.000Z", n: 7 }],
      nothing: null,
    });
  });

  test("a value with no JSON form becomes null", () => {
    expect(toExportJson(undefined)).toBeNull();
  });
});

describe("exportEnvelope", () => {
  test("names the format, the version and the time, then the parts", () => {
    const out = exportEnvelope({ profile: { handle: "ada" }, when: new Date("2026-11-18T09:00:00.000Z") }, NOW);
    expect(out.format).toBe(EXPORT_FORMAT);
    expect(out.version).toBe(EXPORT_VERSION);
    expect(out.exportedAt).toBe("2026-11-18T09:00:00.000Z");
    expect(out.profile).toEqual({ handle: "ada" });
    expect(out.when).toBe("2026-11-18T09:00:00.000Z");
  });

  test("a part cannot overwrite the envelope fields", () => {
    const out = exportEnvelope({ format: "other", version: 9 }, NOW);
    expect(out.format).toBe(EXPORT_FORMAT);
    expect(out.version).toBe(EXPORT_VERSION);
  });
});
