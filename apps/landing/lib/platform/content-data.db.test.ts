import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { decideDbSubmission } from "./content-data";

const RUN = `content-${Date.now().toString(36)}`;
const FORM_KEY = `audit-form-${RUN.replace(/[^a-z0-9]/g, "")}`;
const ACTOR_ID = `${RUN}-actor`;
let submissionId = "";

describe.skipIf(!process.env.DATABASE_URL)("form submission decisions under concurrency", () => {
  beforeAll(async () => {
    await db().formConfig.create({ data: { id: FORM_KEY, name: "Audit form", fields: {} } });
    const row = await db().formSubmission.create({
      data: { formId: FORM_KEY, data: { status: "pending", name: "Audit applicant" } },
      select: { id: true },
    });
    submissionId = row.id;
  });

  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { targetId: submissionId } });
    await db().formConfig.deleteMany({ where: { id: FORM_KEY } });
  });

  test("two owners deciding the same pending submission: exactly one decision is written", async () => {
    const results = await Promise.allSettled([
      decideDbSubmission(submissionId, "accepted", "first", ACTOR_ID),
      decideDbSubmission(submissionId, "rejected", "second", ACTOR_ID),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const decisions = await db().auditEvent.count({ where: { targetId: submissionId, action: "form_submission.decide" } });
    expect(decisions).toBe(1);
  });
});
