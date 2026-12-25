// Notices, staff messages and the review assignment job against a real database. No Slack call is made: the bot's outbox rows are all
// that is written.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { runReviewAssignments } from "./jobs/jobs/review-assignments";
import { accountBanned, deadlineExtended, fulfilmentPaid, orderUpdate, payoutRemoved, reviewerPaid, tell, warned } from "./notices";
import { runQueueHealth } from "./jobs/jobs/queue-health";
import { removeFirstPassPayout } from "./payout-removal";
import { findRecipients, sendStaffMessage, STAFF_MESSAGE_LIMITS } from "./staff-messages";

const RUN = `notices${Date.now().toString(36)}`;
const slackId = (suffix: string) => `U${`${RUN}${suffix}`.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(-10)}`;
const SLACK = [slackId("A"), slackId("B"), slackId("C")];
const HOUR = 3_600_000;
let ada = "";
let bea = "";
let cy = "";

const kinds = async (personId: string) => (await db().notification.findMany({ where: { personId }, orderBy: { createdAt: "asc" } })).map((row) => row.kind);
const dms = async (id: string) => (await db().botOutbox.findMany({ where: { slackId: id }, orderBy: { createdAt: "asc" } })).map((row) => row.kind);
const clear = async () => {
  await db().botOutbox.deleteMany({ where: { slackId: { in: SLACK } } });
  await db().notification.deleteMany({ where: { personId: { in: [ada, bea, cy] } } });
};

describe.skipIf(!process.env.DATABASE_URL)("notices", () => {
  beforeAll(async () => {
    const person = (suffix: string, id: string, bannedAt: Date | null = null) =>
      db().person.create({ data: { email: `${RUN}-${suffix}@example.test`, displayName: suffix, handle: `${RUN}${suffix}`, slackId: id, bannedAt }, select: { id: true } });
    ada = (await person("ada", SLACK[0])).id;
    bea = (await person("bea", SLACK[1])).id;
    cy = (await person("cy", SLACK[2], new Date())).id;
  });

  afterAll(async () => {
    await clear();
    await db().shopOrder.deleteMany({ where: { personId: ada } });
    await db().project.deleteMany({ where: { ownerId: ada } });
    await db().auditEvent.deleteMany({ where: { actorId: { in: [bea, "job:review-assignments"] } } });
    await db().person.deleteMany({ where: { id: { in: [ada, bea, cy] } } });
  });

  test("moderation notices reach a banned person whatever their switches say", async () => {
    await db().notificationPref.create({ data: { personId: cy, kind: "moderation", enabled: false } });
    await accountBanned(cy, "Spam", null, `${RUN}-ban`);
    await warned(cy, "Please stop", `${RUN}-warn`);
    await tell(cy, "project-update", { title: "Not for a banned person" }, `${RUN}-other`);
    expect(await kinds(cy)).toEqual(["moderation", "moderation"]);
    expect(await dms(SLACK[2])).toEqual(["notice:moderation", "notice:moderation"]);
  });

  test("an order move tells the buyer once per state", async () => {
    await clear();
    const order = await db().shopOrder.create({ data: { number: `${RUN}-1`, personId: ada, totalOre: 40 } as never, select: { id: true } });
    await orderUpdate(order.id, "shipped");
    await orderUpdate(order.id, "shipped");
    expect(await dms(SLACK[0])).toEqual(["notice:order-update"]);
  });

  test("sending an order again after an undone shipment tells the buyer and the fulfiller again", async () => {
    await clear();
    const texts = async (id: string) => (await db().botOutbox.findMany({ where: { slackId: id }, orderBy: { createdAt: "asc" } })).map((row) => row.text);
    const number = `${RUN}-2`;
    const order = await db().shopOrder.create({ data: { number, personId: ada, totalOre: 40, trackingNumber: "FIRST-1" } as never, select: { id: true } });
    const send = async () => {
      await orderUpdate(order.id, "ordered");
      await orderUpdate(order.id, "shipped");
      await orderUpdate(order.id, "delivered");
      await fulfilmentPaid(bea, number, 2);
    };
    await send();
    await db().orderStatusEvent.create({ data: { orderId: order.id, status: "unfulfilled", actorId: bea } });
    await db().shopOrder.update({ where: { id: order.id }, data: { trackingNumber: "SECOND-2" } });
    await send();
    // A retried call for the same attempt still queues nothing new.
    await send();

    const buyer = await texts(SLACK[0]);
    expect(buyer).toHaveLength(6);
    expect(buyer.filter((text) => text.includes("SECOND-2"))).toHaveLength(1);
    expect(await texts(SLACK[1])).toHaveLength(2);
  });

  test("a staff message skips banned and opted-out people and is rate limited", async () => {
    await clear();
    await db().notificationPref.create({ data: { personId: bea, kind: "team-message", enabled: false } });
    const send = () => sendStaffMessage({ actorId: bea, recipients: [ada, bea, cy], title: "Hello", body: "Build night" });
    expect(await send()).toEqual({ ok: true, count: 1, dms: 1 });
    expect(await dms(SLACK[0])).toEqual(["notice:team-message"]);
    expect(await kinds(bea)).toEqual([]);
    for (let i = 1; i < STAFF_MESSAGE_LIMITS.many.limit; i += 1) await send();
    expect((await send()).ok).toBe(false);
    expect(await findRecipients([`u-${RUN}ada`])).toEqual([ada]);
  }, 30_000);

  test("the reviewer hears about pay recorded and taken back, and the builder about an extension", async () => {
    await clear();
    await db().notificationPref.deleteMany({ where: { personId: bea } });
    const since = new Date();
    const until = new Date("2099-01-02T03:04:00Z");
    const project = await db().project.create({ data: { ownerId: ada, title: "Paid", deadlineExtendedUntil: until }, select: { id: true, seq: true, title: true } });
    await db().reviewPayout.create({ data: { reviewerId: bea, projectId: project.id, kind: "first-pass-approve", amountOre: 7, status: "pending" } as never });
    await reviewerPaid(bea, project, since);
    await db().$transaction((tx) => removeFirstPassPayout(tx, { actorId: bea, projectId: project.id, reviewerId: bea, reason: "Test" }));
    await payoutRemoved({ seq: project.seq }, since);
    expect(await dms(SLACK[1])).toEqual(["notice:staff-pay", "notice:staff-pay"]);
    await deadlineExtended(project.seq);
    expect(await dms(SLACK[0])).toEqual(["notice:project-update"]);
  });

  test("the queue digest is off by default and posts once a day", async () => {
    const channelId = "C0TESTDIGEST";
    const posts = () => db().botOutbox.count({ where: { slackId: channelId } });
    await db().botOutbox.deleteMany({ where: { slackId: channelId } });
    await db().project.create({ data: { ownerId: ada, title: "Waiting", status: "submitted" } });
    const at = (hour: number) => new Date(Date.UTC(2002, 0, 1, hour));
    const on = { LOADOUT_QUEUE_DIGEST_POSTS: "on", LOADOUT_QUEUE_DIGEST_CHANNEL_ID: channelId };
    await runQueueHealth(at(10), {});
    await runQueueHealth(at(8), on);
    expect(await posts()).toBe(0);
    await runQueueHealth(at(10), on);
    await runQueueHealth(at(11), on);
    expect(await posts()).toBe(1);
    await db().botOutbox.deleteMany({ where: { slackId: channelId } });
  });

  test("the assignment job is off by default, reminds after a day and releases after three", async () => {
    await clear();
    const reshippedAt = new Date("2001-01-01T00:00:00Z");
    const project = await db().project.create({ data: { ownerId: ada, title: "Again", status: "submitted", assignedTo: bea, reshippedAt }, select: { id: true } });
    const at = (hours: number) => new Date(reshippedAt.getTime() + hours * HOUR);
    const on = { LOADOUT_REVIEW_ASSIGNMENT_REMINDERS: "on" };
    expect(await runReviewAssignments(at(25), {})).toEqual({ status: "off" });
    await runReviewAssignments(at(25), on);
    await runReviewAssignments(at(26), on);
    expect(await kinds(bea)).toEqual(["review-assignment"]);
    await runReviewAssignments(at(73), on);
    await runReviewAssignments(at(74), on);
    expect(await kinds(bea)).toEqual(["review-assignment", "review-assignment"]);
    expect((await db().project.findUniqueOrThrow({ where: { id: project.id } })).assignedTo).toBeNull();
  });
});
