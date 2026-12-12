import { describe, expect, test } from "bun:test";
import { dataExportAudit, EXPORT_JOURNAL_FIELDS, EXPORT_PROJECT_FIELDS } from "./privacy-data";
import { exportedFormSubmission } from "./privacy";

// buildExport needs the database, so check that the successful-build path is wired to the audit helper in its source.
test("a successful export writes an export_downloaded audit row", async () => {
  const text = await Bun.file(new URL("./privacy-data.ts", import.meta.url)).text();
  expect(text).toContain("await recordAudit(db()");
  expect(text).toContain('action: "person.export_downloaded"');
  expect(text.indexOf("const envelope = exportEnvelope(parts, now)")).toBeLessThan(text.indexOf('action: "person.export_downloaded"'));
  expect(text.indexOf('action: "person.export_downloaded"')).toBeLessThan(text.indexOf("return envelope"));
});

// The Slack bot's data (memory consent, remembered facts, style opt-out) is keyed by the person's Slack id and is read once, before the
// bundle is built. The person's Slack id is part of the person select, and the bot part goes into the parts the envelope wraps.
test("the export reads the bot's data by the person's Slack id and puts it in the bundle", async () => {
  const text = await Bun.file(new URL("./privacy-data.ts", import.meta.url)).text();
  expect(text).toContain("slackId: true,");
  expect(text).toContain("const slackBot = await botExportFor(person.slackId);");
  expect(text).toContain("slackBot,");
  expect(text.indexOf("const slackBot = await botExportFor(person.slackId);")).toBeLessThan(text.indexOf("const envelope = exportEnvelope(parts, now)"));
});

describe("EXPORT_PROJECT_FIELDS", () => {
  test("includes builder record fields without exposing reviewer-only notes or fit decisions", () => {
    expect(Object.keys(EXPORT_PROJECT_FIELDS)).not.toContain("reviewNote");
    expect(Object.keys(EXPORT_PROJECT_FIELDS)).toContain("changeNote");
    expect(Object.keys(EXPORT_PROJECT_FIELDS)).toContain("capabilityStatement");
    expect(Object.keys(EXPORT_PROJECT_FIELDS)).toContain("openSourceLicense");
    expect(Object.keys(EXPORT_PROJECT_FIELDS)).toContain("researchMode");
    expect(Object.keys(EXPORT_PROJECT_FIELDS)).toContain("aiUseCategories");
    expect(Object.keys(EXPORT_PROJECT_FIELDS)).toContain("aiEstimatedPercent");
    expect(Object.keys(EXPORT_PROJECT_FIELDS)).toContain("aiGeneratedDescription");
    expect(Object.keys(EXPORT_PROJECT_FIELDS)).not.toContain("fitGateOutcome");
  });
});

describe("EXPORT_JOURNAL_FIELDS", () => {
  test("a personal export omits the reviewer-only Lapse URL", () => {
    expect(Object.keys(EXPORT_JOURNAL_FIELDS)).not.toContain("lapseUrl");
    expect(Object.keys(EXPORT_JOURNAL_FIELDS)).toContain("title");
  });
});

test("a builder's export includes their Custom Order requests and quote history", async () => {
  const text = await Bun.file(new URL("./privacy-data.ts", import.meta.url)).text();
  expect(text).toContain("db().customOrder.findMany(");
  expect(text).toContain("customOrders,");
  expect(text).toContain("country: true");
  expect(text).toContain("deliveryTerms: true");
  expect(text).not.toContain("createdById: true");
});

test("a builder's export includes their own form submissions and answers", async () => {
  const text = await Bun.file(new URL("./privacy-data.ts", import.meta.url)).text();
  expect(text).toContain("db().formSubmission.findMany(");
  expect(text).toContain("where: { personId }");
  expect(text).toContain("exportedFormSubmission");
  expect(text).toContain("formSubmissions,");
});

test("a form answer export omits staff-only review fields", () => {
  const submittedAt = new Date("2026-12-09T12:00:00.000Z");
  expect(exportedFormSubmission({
    formId: "reviewer",
    data: {
      answers: { why: "I want to help." },
      status: "accepted",
      decided_by: "staff-person-id",
      decision_note: "Staff-only note",
      interesting_by: "staff-person-id",
      slack_id: "U123",
      name: "Builder",
    },
    createdAt: submittedAt,
  })).toEqual({ formKey: "reviewer", answers: { why: "I want to help." }, status: "accepted", submittedAt });
});

describe("dataExportAudit", () => {
  test("records the downloader, the person and the channel", () => {
    expect(dataExportAudit("p1", "settings", "actor1")).toEqual({
      actorId: "actor1",
      action: "person.data_exported",
      targetType: "Person",
      targetId: "p1",
      reason: "A builder downloaded their own data.",
      after: { channel: "settings", keyId: null },
    });
  });

  test("an API download also names the key that asked", () => {
    expect(dataExportAudit("p1", "api", "p1", "k1").after).toEqual({ channel: "api", keyId: "k1" });
  });
});
