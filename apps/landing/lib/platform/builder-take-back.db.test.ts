// "Take it back" on a resubmission puts the project back where it was: changes requested, with the reviewer's note and the same
// resubmit window. A first submission goes back to a draft, as before.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";
import { submissionsClosedFor, TAKE_BACK_FINAL_MESSAGE } from "./submission-deadline";

const realSession = await import("./session");
const realEligibility = await import("./eligibility-gate");
const realCache = await import("next/cache");

const viewer = { id: "" };
mock.module("next/cache", () => ({ ...realCache, revalidatePath: () => {} }));
mock.module("./session", () => ({ ...realSession, requireWritableViewer: async () => viewer }));
mock.module("./eligibility-gate", () => ({ ...realEligibility, admissionRefusal: async () => null }));

const { unsubmitShip } = await import("./ship-actions");

const RUN = `builder-take-back-${Date.now().toString(36)}`;
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR);

function form(projectId: string): FormData {
  const data = new FormData();
  data.set("projectId", projectId);
  return data;
}

const read = (id: string) =>
  db().project.findUniqueOrThrow({
    where: { id },
    select: { status: true, reviewNote: true, reviewReason: true, submittedAt: true, statusChangedAt: true, firstShippedAt: true, deadlineExtendedUntil: true, reshippedAt: true, resubmitCount: true },
  });

describe.skipIf(!process.env.DATABASE_URL)("taking a ship back", () => {
  const projects: string[] = [];

  beforeAll(async () => {
    const person = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Take back builder" }, select: { id: true } });
    viewer.id = person.id;
  });

  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { targetId: { in: projects } } });
    if (viewer.id) await db().person.deleteMany({ where: { id: viewer.id } });
    mock.restore();
  });

  test("a resubmission keeps the reviewer's note and stays resubmittable after the deadline", async () => {
    const deadline = ago(10);
    const asked = ago(5);
    const project = await db().project.create({
      data: {
        ownerId: viewer.id, title: "Resubmitted", track: "Tools", status: "submitted",
        firstShippedAt: ago(40), submittedAt: ago(1), statusChangedAt: ago(1), reshippedAt: ago(1), resubmitCount: 1,
        reviewNote: "Add the wiring diagram.", reviewReason: "readme",
      },
      select: { id: true },
    });
    projects.push(project.id);
    await db().auditEvent.create({ data: { actorId: viewer.id, action: "review.verdict", targetType: "project", targetId: project.id, reason: "Add the wiring diagram.", after: { verdict: "needs_changes" }, createdAt: asked } });

    expect((await unsubmitShip({ status: "idle" }, form(project.id))).status).toBe("saved");

    const row = await read(project.id);
    expect(row).toMatchObject({ status: "needs-changes", reviewNote: "Add the wiring diagram.", reviewReason: "readme", submittedAt: null, reshippedAt: null, resubmitCount: 0 });
    expect(row.statusChangedAt).toEqual(asked);
    expect(submissionsClosedFor(row, new Date(), deadline)).toBe(false);
  });

  test("a first submission goes back to a draft", async () => {
    const project = await db().project.create({
      data: { ownerId: viewer.id, title: "First ship", track: "Tools", status: "submitted", firstShippedAt: ago(1), submittedAt: ago(1), statusChangedAt: ago(1) },
      select: { id: true },
    });
    projects.push(project.id);
    expect((await unsubmitShip({ status: "idle" }, form(project.id))).status).toBe("saved");
    expect(await read(project.id)).toMatchObject({ status: "draft", submittedAt: null });
  });

  test("after the deadline a first submission is only taken back once the builder has confirmed it is for good", async () => {
    const saved = process.env.LOADOUT_SUBMISSION_DEADLINE;
    process.env.LOADOUT_SUBMISSION_DEADLINE = ago(10).toISOString();
    try {
      const first = async (over: Record<string, unknown> = {}) => {
        const project = await db().project.create({
          data: { ownerId: viewer.id, title: "Late take back", track: "Tools", status: "submitted", firstShippedAt: ago(20), submittedAt: ago(20), statusChangedAt: ago(20), ...over },
          select: { id: true },
        });
        projects.push(project.id);
        return project.id;
      };

      const closed = await first();
      expect(await unsubmitShip({ status: "idle" }, form(closed))).toMatchObject({ status: "error", field: "confirmFinal", message: TAKE_BACK_FINAL_MESSAGE });
      expect((await read(closed)).status).toBe("submitted");
      const confirmed = form(closed);
      confirmed.set("confirmFinal", "yes");
      expect((await unsubmitShip({ status: "idle" }, confirmed)).status).toBe("saved");
      expect((await read(closed)).status).toBe("draft");

      // An extension still lets them ship it again, so nothing needs confirming.
      const extended = await first({ deadlineExtendedUntil: new Date(Date.now() + HOUR) });
      expect((await unsubmitShip({ status: "idle" }, form(extended))).status).toBe("saved");
    } finally {
      if (saved === undefined) delete process.env.LOADOUT_SUBMISSION_DEADLINE;
      else process.env.LOADOUT_SUBMISSION_DEADLINE = saved;
    }
  });
});
