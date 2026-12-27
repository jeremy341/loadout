// What the review site reads from real rows, against a real database: history past the old 400-row limit, unship and ban lift in the
// history, removed first passes, real ships and referrals with no sample rows outside sample mode, idea moderation and note
// screenshots. Only the session and Next's cache are stood in.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { db } from "./db";
import * as realSession from "./session";

type Viewer = { id: string; displayName: string; access: Record<string, unknown> };
let viewer: Viewer;
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("./session", () => ({ ...realSession, requireAccess: async () => viewer }));

const extras = await import("./desk-extras");
const actions = await import("./review-actions");
const ideas = await import("./ideas-data");
const views = await import("./ideas-view-data");
const desk = await import("@/reviewer-dash/lib/db");

const RUN = `hist${Date.now().toString(36)}`;
const IDLE = { status: "idle" } as const;
const REASON = "Checked the evidence on the project and the ledger before doing this.";
const ids = { owner: "", builder: "", first: "", other: "" };

const staff = (id: string, over: Record<string, unknown> = {}): Viewer => ({
  id,
  displayName: "Reviewer",
  access: { isOwner: false, isReviewer: true, canSecondPass: false, canEditSubmission: false, reviewQueues: "both", ...over },
});
const owner = () => staff(ids.owner, { isOwner: true, canSecondPass: true });

function form(seq: number, fields: Record<string, string | File> = {}): FormData {
  const fd = new FormData();
  fd.set("ship", String(seq));
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

async function ship(data: Record<string, unknown> = {}) {
  return db().project.create({
    data: { ownerId: ids.builder, title: `${RUN} ship`, status: "second-pass", submittedAt: new Date(), firstShippedAt: new Date(), statusChangedAt: new Date(), ...data },
    select: { id: true, seq: true },
  });
}
const audit = (targetId: string, action: string, after: Record<string, unknown>, createdAt: Date, actorId = ids.first) =>
  db().auditEvent.create({ data: { actorId, action, targetType: "project", targetId, reason: "Because.", after: after as never, createdAt } });

// The same work as production: no sample rows.
async function inProduction<T>(work: () => Promise<T>): Promise<T> {
  const env = process.env as Record<string, string | undefined>;
  const before = env.NODE_ENV;
  env.NODE_ENV = "production";
  try {
    return await work();
  } finally {
    env.NODE_ENV = before;
  }
}

describe.skipIf(!process.env.DATABASE_URL)("review site real data", () => {
  let uploadDir = "";

  beforeAll(async () => {
    uploadDir = await mkdtemp(path.join(tmpdir(), "loadout-notes-"));
    process.env.LOADOUT_UPLOAD_DIR = uploadDir;
    process.env.LOADOUT_UPLOADS = "true";
    for (const key of Object.keys(ids) as (keyof typeof ids)[]) {
      ids[key] = (await db().person.create({ data: { email: `${RUN}-${key}@example.test`, displayName: `${RUN}${key}`, handle: `${RUN}${key}` }, select: { id: true } })).id;
    }
  });

  afterAll(async () => {
    const people = Object.values(ids);
    const projects = (await db().project.findMany({ where: { ownerId: { in: people } }, select: { id: true } })).map((project) => project.id);
    await db().referral.deleteMany({ where: { referrerId: { in: people } } });
    await db().idea.deleteMany({ where: { authorId: { in: people } } });
    await db().reviewPayout.deleteMany({ where: { reviewerId: { in: people } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().auditEvent.deleteMany({ where: { OR: [{ targetId: { in: [...projects, ...people] } }, { actorId: { in: people } }] } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
    await rm(uploadDir, { recursive: true, force: true });
  });

  test("a verdict and a note survive hundreds of newer heartbeats", async () => {
    const project = await ship();
    await audit(project.id, "review.verdict", { verdict: "first_pass_approved", claimedMinutes: 120, approvedMinutes: 90 }, new Date(Date.now() - 86_400_000));
    await audit(project.id, "review.note", { body: "An old note" }, new Date(Date.now() - 86_400_000));
    await db().auditEvent.createMany({ data: Array.from({ length: 450 }, () => ({ actorId: ids.first, action: "review.heartbeat", targetType: "project", targetId: project.id, reason: "Heartbeat." })) });
    expect((await desk.listReviewAuditsForProject(project.seq)).map((row) => row.verdict)).toEqual(["first_pass_approved"]);
    expect((await desk.listProjectNotes(project.seq)).map((note) => note.body)).toEqual(["An old note"]);
    expect((await desk.listReviewAudits(Infinity)).some((row) => row.project_id === project.seq)).toBe(true);
    // By the session id a signed-in reviewer has, and by the team-page key (the email handle while the sample team is on).
    for (const key of [ids.first, `${RUN}_first`]) {
      expect((await desk.listReviewAudits(100, key)).some((row) => row.project_id === project.seq), key).toBe(true);
    }
  });

  test("an unship stays in the history after the ship leaves the desk", async () => {
    const project = await ship();
    viewer = owner();
    expect((await actions.unshipProject(IDLE, form(project.seq, { reason: REASON }))).status).toBe("saved");
    const row = (await desk.listReviewAudits(Infinity)).find((item) => item.project_id === project.seq);
    expect(row?.verdict).toBe("unshipped");
    expect(row?.on_desk).toBe(false);
  });

  test("an hour correction is in the history, and is nobody's review", async () => {
    const project = await ship({ status: "approved", approvedMinutes: 120 });
    viewer = owner();
    expect((await actions.correctApprovedHours(IDLE, form(project.seq, { hours: "1.5", reason: REASON }))).status).toBe("saved");
    const [row] = await desk.listReviewAuditsForProject(project.seq);
    expect(row).toMatchObject({ verdict: "hours_corrected", approved_hours: null });
    expect(row.note).toContain("Approved total is now 1.5h.");
    expect((await desk.listReviewAudits(Infinity)).some((item) => item.project_id === project.seq)).toBe(true);
    expect((await desk.reviewerStatsBySlackId()).get(`${RUN}_owner`)).toBeUndefined();
    const { feedText } = await import("@/reviewer-dash/lib/deskViews");
    expect(feedText(row.reviewer, row.verdict, "Ship")).toEndWith(" corrected the hours on Ship");
  });

  test("the Reviewed list is dated and ordered by the verdict, not the ship", async () => {
    const early = await ship({ status: "approved", submittedAt: new Date(Date.now() - 60_000), firstShippedAt: new Date(Date.now() - 60_000) });
    const late = await ship({ status: "approved", submittedAt: new Date(Date.now() - 900_000_000), firstShippedAt: new Date(Date.now() - 900_000_000) });
    await audit(early.id, "review.verdict", { verdict: "approved" }, new Date(Date.now() - 172_800_000));
    const verdictAt = new Date(Date.now() - 3_600_000);
    await audit(late.id, "review.verdict", { verdict: "approved" }, verdictAt);
    const rows = (await desk.listReviewedProjects()).filter((row) => row.id === early.seq || row.id === late.seq);
    expect(rows.map((row) => row.id)).toEqual([late.seq, early.seq]);
    expect(rows[0].reviewed_at).toBe(verdictAt.toISOString());
  });

  test("only a project whose page would open is linked", async () => {
    const parked = await ship();
    const approved = await ship({ status: "approved" });
    const unshipped = await ship({ status: "draft" });
    const seqs = [parked.seq, approved.seq, unshipped.seq];
    const open = async (canFraudReview: boolean) => [...(await desk.openableProjectIds({ reviewQueues: "both", canFraudReview }, seqs))].sort();
    expect(await open(false)).toEqual([approved.seq]);
    expect(await open(true)).toEqual([parked.seq, approved.seq].sort());
  });

  test("a removed first pass is not counted, and unships are not reviews", async () => {
    const project = await ship();
    await audit(project.id, "review.verdict", { verdict: "first_pass_approved" }, new Date(Date.now() - 60_000), ids.other);
    const counted = async () => (await desk.listStatsAudits()).filter((row) => row.project_id === project.seq).length;
    expect(await counted()).toBe(1);
    // With the sample team on (outside production), a team row is keyed by the email handle.
    expect((await desk.reviewerStatsBySlackId()).get(`${RUN}_other`)?.reviews).toBe(1);
    await audit(project.id, "review.payout_removed", { reviewerId: ids.other, amountOre: 4 }, new Date());
    expect(await counted()).toBe(0);
  });

  test("real ships, builders and referrals, and no invented rows outside sample mode", async () => {
    const project = await ship({ status: "approved", approvedMinutes: 120 });
    await db().referral.create({ data: { referrerId: ids.builder, referredId: ids.other } });
    await inProduction(async () => {
      const projects = await desk.listProjects(undefined, { limit: Infinity });
      expect(projects.every((row) => row.id >= 100_000)).toBe(true);
      expect(projects.find((row) => row.id === project.seq)?.users?.display_name).toBe(`${RUN}builder`);
      expect((await desk.listPlayers()).every((row) => row.live)).toBe(true);
      expect(await desk.listShowNTellRounds()).toEqual([]);
      expect((await desk.listReferrals()).find((row) => row.referred_id === ids.other)?.referrer_name).toBe(`${RUN}builder`);
    });
  });

  test("lifting a project ban returns the ship to where it was, owners only", async () => {
    const parked = await ship({ status: "banned", bannedAt: new Date(), firstPassBy: ids.first, firstPassMinutes: 60 });
    const proposed = await ship({ status: "banned", bannedAt: new Date(), firstPassBy: ids.first });
    viewer = staff(ids.first);
    expect((await extras.liftProjectBan(IDLE, form(parked.seq, { reason: REASON }))).status).toBe("error");
    viewer = owner();
    expect((await extras.liftProjectBan(IDLE, form(parked.seq, { reason: REASON }))).status).toBe("saved");
    expect((await extras.liftProjectBan(IDLE, form(proposed.seq, { reason: REASON }))).status).toBe("saved");
    const after = await db().project.findMany({ where: { id: { in: [parked.id, proposed.id] } }, select: { id: true, status: true, bannedAt: true, firstPassBy: true } });
    expect(after.find((row) => row.id === parked.id)).toMatchObject({ status: "second-pass", bannedAt: null, firstPassBy: ids.first });
    expect(after.find((row) => row.id === proposed.id)).toMatchObject({ status: "submitted", bannedAt: null, firstPassBy: null });
    expect((await desk.listReviewAuditsForProject(parked.seq))[0]?.verdict).toBe("ban_lifted");
  });

  test("a removed idea is hidden from builders until it is restored", async () => {
    const idea = await db().idea.create({ data: { authorId: ids.builder, title: `${RUN} idea`, body: "A body for the idea." }, select: { id: true } });
    const listed = async () => (await ideas.listIdeas(ids.other, { query: RUN })).some((row) => row.id === idea.id);
    expect(await listed()).toBe(true);
    expect((await ideas.removeIdea(ids.owner, idea.id, "")).ok).toBe(false);
    expect((await ideas.removeIdea(ids.owner, idea.id, "Off topic")).ok).toBe(true);
    expect(await listed()).toBe(false);
    expect(await views.getIdea(ids.other, idea.id)).toBeNull();
    expect((await ideas.voteIdea(ids.other, idea.id, 1)).ok).toBe(false);
    expect((await ideas.pageStaffIdeas(RUN)).rows.find((row) => row.id === idea.id)?.removeReason).toBe("Off topic");
    expect((await ideas.restoreIdea(ids.owner, idea.id)).ok).toBe(true);
    expect(await listed()).toBe(true);
  });

  test("a note keeps its screenshot", async () => {
    const project = await ship({ status: "submitted" });
    viewer = staff(ids.first);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const bad = await actions.addReviewNote(IDLE, form(project.seq, { body: "Not a picture", image: new File(["not a picture at all"], "a.png") }));
    expect(bad.status).toBe("error");
    expect((await actions.addReviewNote(IDLE, form(project.seq, { body: "With a picture", image: new File([png], "a.png") }))).status).toBe("saved");
    const [note] = await desk.listProjectNotes(project.seq);
    expect(note.image_url).toMatch(new RegExp(`^/api/projects/${project.seq}/note-images/[A-Za-z0-9_-]+\\.png$`));
  });
});
