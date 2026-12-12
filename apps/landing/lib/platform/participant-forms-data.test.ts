import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { formSubmissionView } from "./content-data";
import { db } from "./db";
import { getParticipantForm, submitParticipantForm } from "./participant-forms-data";
import { formResponseRevision } from "./participant-forms";

const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const personId = `form-test-${runId}`;
const formKeys = [`forms-${runId}-open`, `forms-${runId}-parallel`, `forms-${runId}-closed`, `forms-${runId}-malformed-close`, `forms-${runId}-changed`];
const questions = [{ key: "why", label: "Why?" }, { key: "what", label: "What have you tried?" }];

describe.skipIf(!process.env.DATABASE_URL)("participant form storage", () => {
  beforeAll(async () => {
    await db().person.create({ data: { id: personId, email: `${personId}@example.invalid`, displayName: "Forms Test Builder" } });
    await db().formConfig.create({
      data: { id: formKeys[0], name: "Open form", fields: { description: "Two questions.", questions }, open: true },
    });
    await db().formConfig.create({
      data: { id: formKeys[1], name: "Parallel form", fields: { description: "Two questions.", questions }, open: true },
    });
    await db().formConfig.create({
      data: { id: formKeys[2], name: "Expired close time", fields: { description: "", questions, closeAt: "2026-01-01T00:00:00.000Z" }, open: true },
    });
    await db().formConfig.create({
      data: { id: formKeys[3], name: "Malformed close time", fields: { description: "", questions, closeAt: 123 }, open: true },
    });
    await db().formConfig.create({
      data: { id: formKeys[4], name: "Form that changes", fields: { description: "Original description.", questions }, open: true },
    });
  });

  afterAll(async () => {
    await db().formSubmission.deleteMany({ where: { formId: { in: formKeys } } });
    await db().formConfig.deleteMany({ where: { id: { in: formKeys } } });
    await db().person.deleteMany({ where: { id: personId } });
  });

  test("reads the saved form and this participant's submission state", async () => {
    expect(await getParticipantForm("unknown-form", personId)).toBeNull();
    expect(await getParticipantForm(formKeys[0], personId)).toMatchObject({
      config: { form_key: formKeys[0], title: "Open form", description: "Two questions.", questions },
      open: true,
      submittedAt: null,
    });
  });

  test("refuses unknown, closed, and invalid form posts", async () => {
    expect(await submitParticipantForm("unknown-form", personId, ["A", "B"], "")).toEqual({ status: "unknown" });
    expect(await submitParticipantForm(formKeys[2], personId, ["A", "B"], "")).toEqual({ status: "closed" });
    expect(await submitParticipantForm(formKeys[3], personId, ["A", "B"], "")).toEqual({ status: "closed" });
    const form = (await getParticipantForm(formKeys[0], personId))!;
    expect(await submitParticipantForm(formKeys[0], personId, ["", "B"], formResponseRevision(formKeys[0], form.config))).toEqual({
      status: "invalid",
      errors: ["Enter an answer.", undefined],
    });
  });

  test("writes a reviewer-compatible pending submission once per person and form", async () => {
    const form = (await getParticipantForm(formKeys[0], personId))!;
    const revision = formResponseRevision(formKeys[0], form.config);
    expect(await submitParticipantForm(formKeys[0], personId, ["  Because  ", "  A small project. "], revision)).toEqual({ status: "saved" });
    const row = await db().formSubmission.findFirst({ where: { formId: formKeys[0], personId } });
    expect(row).not.toBeNull();
    expect(formSubmissionView(row!)).toMatchObject({
      form_key: formKeys[0],
      slack_id: "",
      name: "Forms Test Builder",
      answers: { why: "Because", what: "A small project." },
      status: "pending",
    });
    expect((await getParticipantForm(formKeys[0], personId))?.submittedAt).toEqual(row!.createdAt);
    expect(await submitParticipantForm(formKeys[0], personId, ["Another", "answer"], revision)).toEqual({ status: "already-submitted" });
    expect(await db().formSubmission.count({ where: { formId: formKeys[0], personId } })).toBe(1);
  });

  test("serializes concurrent duplicate posts and stores one row", async () => {
    const form = (await getParticipantForm(formKeys[1], personId))!;
    const revision = formResponseRevision(formKeys[1], form.config);
    const results = await Promise.all([
      submitParticipantForm(formKeys[1], personId, ["First", "Response"], revision),
      submitParticipantForm(formKeys[1], personId, ["Second", "Response"], revision),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(["already-submitted", "saved"]);
    expect(await db().formSubmission.count({ where: { formId: formKeys[1], personId } })).toBe(1);
  });

  test("refuses a stale page when the owner edits a visible question", async () => {
    const form = (await getParticipantForm(formKeys[4], personId))!;
    const oldRevision = formResponseRevision(formKeys[4], form.config);
    await db().formConfig.update({
      where: { id: formKeys[4] },
      data: { fields: { description: "Updated description.", questions: questions.map((question) => ({ ...question, label: `Updated: ${question.label}` })) } },
    });
    expect(await submitParticipantForm(formKeys[4], personId, ["Old answer", "Old answer"], oldRevision)).toEqual({
      status: "invalid",
      errors: [],
      message: "This form changed after you opened it. Reload and try again.",
    });
    expect(await db().formSubmission.count({ where: { formId: formKeys[4], personId } })).toBe(0);
  });
});
