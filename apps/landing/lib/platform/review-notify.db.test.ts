// The review desk's notifications against a real database: the in-app row and the queued DM. No Slack call is made; the bot's
// outbox row is all that is written.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { notifyResubmitted, notifyVerdict } from "./review-notify";

const RUN = `rnotify${Date.now().toString(36)}`;
const slackId = (suffix: string) => `U${`${RUN}${suffix}`.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-10)}`;
let builderId = "";
let reviewerId = "";
let projectId = "";

const inbox = (personId: string) => db().notification.findMany({ where: { personId }, orderBy: { createdAt: "asc" }, select: { kind: true, title: true, body: true, href: true } });
const dms = (id: string) => db().botOutbox.findMany({ where: { slackId: id }, orderBy: { createdAt: "asc" }, select: { kind: true, text: true, href: true } });
const verdict = (after: Record<string, unknown>) =>
  db().auditEvent.create({ data: { actorId: reviewerId, action: "review.verdict", targetType: "project", targetId: projectId, reason: "note", after: after as never } });

describe.skipIf(!process.env.DATABASE_URL)("review notifications", () => {
  beforeAll(async () => {
    const person = (suffix: string, id: string) =>
      db().person.create({ data: { email: `${RUN}-${suffix}@example.test`, displayName: suffix, handle: `${RUN}${suffix}`, slackId: id }, select: { id: true } });
    builderId = (await person("builder", slackId("B"))).id;
    reviewerId = (await person("reviewer", slackId("R"))).id;
    projectId = (await db().project.create({ data: { ownerId: builderId, title: "Notified ship", status: "needs-changes" }, select: { id: true } })).id;
  });

  afterAll(async () => {
    await db().botOutbox.deleteMany({ where: { slackId: { in: [slackId("B"), slackId("R")] } } });
    await db().auditEvent.deleteMany({ where: { targetId: projectId } });
    await db().project.deleteMany({ where: { id: projectId } });
    await db().person.deleteMany({ where: { id: { in: [builderId, reviewerId] } } });
  });

  const tell = (kind: "approved" | "needs_changes", reviewer: string | null, at: number) =>
    notifyVerdict({ ship: { id: projectId, title: "Notified ship", ownerId: builderId }, verdict: kind, note: "Add a readme.", reviewer, decidedAt: new Date(at) });

  test("a verdict reaches the builder in the app and as a queued DM, named only when asked", async () => {
    await tell("needs_changes", null, 1);
    await tell("approved", "Rev", 2);
    expect(await inbox(builderId)).toEqual([
      { kind: "ship-needs-changes", title: "The review team asked for changes on Notified ship", body: "Add a readme.", href: `/dashboard/projects/${projectId}` },
      { kind: "ship-approved", title: "Rev approved Notified ship", body: "Add a readme.", href: `/dashboard/projects/${projectId}` },
    ]);
    expect((await dms(slackId("B"))).map((row) => row.kind)).toEqual(["notice:ship-needs-changes", "notice:ship-approved"]);
  });

  test("a switch stored before notices became automatic is ignored", async () => {
    await db().notificationPref.create({ data: { personId: builderId, kind: "ship-approved", enabled: false } });
    await tell("approved", null, 3);
    expect(await inbox(builderId)).toHaveLength(3);
    expect(await dms(slackId("B"))).toHaveLength(3);
  });

  test("a resubmit tells the reviewer only when the last needs-changes verdict asked for it", async () => {
    await verdict({ verdict: "needs_changes" });
    await notifyResubmitted(projectId);
    expect(await inbox(reviewerId)).toHaveLength(0);

    await new Promise((done) => setTimeout(done, 5));
    await verdict({ verdict: "needs_changes", notifyOnResubmit: true });
    await notifyResubmitted(projectId);
    await notifyResubmitted(projectId);
    const rows = await inbox(reviewerId);
    expect(rows[0]).toMatchObject({ kind: "review-reshipped", title: "Notified ship was shipped again", href: null });
    // The DM is keyed by the verdict, so a second call queues nothing more.
    expect((await dms(slackId("R"))).map((row) => row.kind)).toEqual(["notice:review-reshipped"]);
  });
});
