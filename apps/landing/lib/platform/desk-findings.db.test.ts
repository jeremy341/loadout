// Staff desk bugs found on 24 Dec 2026, against the real database. Run with DATABASE_URL exported and --isolate (the session and
// next/cache module mocks are process-wide).
import { afterAll, describe, expect, mock, test } from "bun:test";
import { renderToReadableStream } from "react-dom/server";
import { buildAuditNote } from "@/reviewer-dash/lib/auditNote";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `desk-findings-${Date.now().toString(36)}`;

let viewer: Record<string, unknown> = {};
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const realHeaders = await import("next/headers");
mock.module("next/headers", () => ({ ...realHeaders, headers: async () => new Headers({ host: "desk.test" }), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
const realNavigation = await import("next/navigation");
mock.module("next/navigation", () => ({ ...realNavigation, useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), usePathname: () => "/review/spot-check", useSearchParams: () => new URLSearchParams() }));
const realSession = await import("./session");
mock.module("./session", () => ({ ...realSession, requireAccess: async () => viewer }));
const realGuard = await import("@/reviewer-dash/lib/guard");
mock.module("@/reviewer-dash/lib/guard", () => ({
  ...realGuard,
  requirePage: async () => ({ session: { slackId: viewer.id, personId: viewer.id, name: "Reviewer" }, isOwner: true, isReviewer: true, canSecondPass: true, canFraudReview: true, reviewQueues: "both" }),
  requireGuidelinesAck: async () => {},
}));

const { db } = await import("./db");
const A = await import("./review-actions");

const IDLE = { status: "idle" } as const;
const NOTE = "Approved after reviewing the repo and demo.";

const people: string[] = [];
const projects: string[] = [];
let reviewerId = "";

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

// The signed-in reviewer of the next action.
function signIn(id: string, over: Record<string, unknown> = {}): void {
  viewer = { id, displayName: "Reviewer", access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both", ...over } };
}

async function reviewer(): Promise<string> {
  if (!reviewerId) reviewerId = await person("reviewer");
  signIn(reviewerId);
  return reviewerId;
}

type Entry = { authorId: string; minutes: number; status?: string; reviewAction?: string; keptMinutes?: number };

async function project(ownerId: string, entries: Entry[], over: Record<string, unknown> = {}): Promise<{ id: string; seq: number }> {
  const claimant = await reviewer();
  const now = new Date();
  const row = await db().project.create({
    data: {
      ownerId, title: `Desk ${projects.length} ${RUN}`.slice(0, 60), track: "Tools", status: "in-review",
      submittedAt: now, firstShippedAt: now, claimedBy: claimant, claimedAt: now, claimHeartbeatAt: now, ...over,
    },
    select: { id: true, seq: true },
  });
  projects.push(row.id);
  for (const entry of entries) {
    await db().journalEntry.create({
      data: { projectId: row.id, authorId: entry.authorId, title: "Work", body: "Work on the project.", hours: entry.minutes / 60, status: entry.status ?? "logged", reviewAction: entry.reviewAction, keptMinutes: entry.keptMinutes },
    });
  }
  return row;
}

function form(seq: number, fields: Record<string, string>): FormData {
  const data = new FormData();
  data.set("ship", String(seq));
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const auditNote = buildAuditNote({
  "TECHNICAL FEATURES": "a concrete description of the features I checked",
  "DEFLATION REASON": "I lowered the hours because the commits were not descriptive",
  "AGE JUSTIFICATION": "Not applicable for this builder",
  NOTES: "Originality and technical depth were checked against the repo and demo",
});
const approve = (seq: number, extra: Record<string, string> = {}) => A.reviewVerdict(IDLE, form(seq, { verdict: "approve", note: NOTE, auditNote, ...extra }));
const stored = (id: string) => db().project.findUniqueOrThrow({ where: { id } });

// What a fraud score clearing a parked ship and a final reviewer claiming it would do.
async function toSecondPass(projectId: string): Promise<void> {
  const now = new Date();
  await db().project.update({ where: { id: projectId }, data: { status: "second-pass", claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now } });
}

// A builder ships the approved project again: it is back in the first pass with the reviewer's claim.
async function shipUpdate(projectId: string, entries: Entry[]): Promise<void> {
  const now = new Date();
  await db().project.update({ where: { id: projectId }, data: { status: "in-review", isUpdate: true, submittedAt: now, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now } });
  for (const entry of entries) await db().journalEntry.create({ data: { projectId, authorId: entry.authorId, title: "More", body: "More work.", hours: entry.minutes / 60, status: "logged" } });
}

async function approveBothPasses(ship: { id: string; seq: number }, extra: Record<string, string> = {}): Promise<void> {
  expect((await approve(ship.seq, extra)).status).toBe("saved");
  await toSecondPass(ship.id);
  expect((await approve(ship.seq, extra)).status).toBe("saved");
}

// Approved minutes each person's track progress counts, over every project of theirs.
async function progress(personId: string): Promise<number> {
  const { creditedProjects, creditedTrackMinutesForAll } = await import("./credited-progress-data");
  const own = (await creditedProjects(db(), personId)).reduce((sum, row) => sum + row.approvedMinutes, 0);
  const all = (await creditedTrackMinutesForAll(db())).filter((row) => row.personId === personId).reduce((sum, row) => sum + row.minutes, 0);
  expect(all).toBe(own);
  return own;
}

describe.skipIf(!HAS_DB)("staff desk findings", () => {
  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { targetId: { in: [...projects, ...people] } } });
    await db().reviewPayout.deleteMany({ where: { projectId: { in: projects } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("a software ship parked for its fraud score stays on the desk, labelled, and can be noted and unshipped", async () => {
    const owner = await person("parked");
    const ship = await project(owner, [{ authorId: owner, minutes: 600 }]);
    expect((await approve(ship.seq)).status).toBe("saved");
    expect((await stored(ship.id)).status).toBe("fraud-review");

    const { listDeskShips } = await import("./review-data");
    expect((await listDeskShips()).map((row) => row.seq)).toContain(ship.seq);
    const desk = await import("@/reviewer-dash/lib/db");
    expect((await desk.getProject(ship.seq))?.project.status).toBe("fraud_review");
    expect((await desk.listSecondReviewProjects()).map((row) => row.id)).toContain(ship.seq);
    const { default: SpotCheckPage } = await import("@/app/(reviewer)/reviewer/review/(tabs)/spot-check/page");
    const stream = await renderToReadableStream(await SpotCheckPage({ searchParams: Promise.resolve({}) }));
    await stream.allReady;
    const html = await new Response(stream).text();
    expect(html).toContain("Waiting for a fraud score");
    expect(html).toContain(`Desk ${projects.length - 1} ${RUN}`.slice(0, 60));

    // The desk offers a hold on a parked ship (reviewGates.ts), so the action takes it.
    expect((await A.placeHold(IDLE, form(ship.seq, { reason: "Checking the hours while the score is out." }))).status).toBe("saved");
    expect((await A.releaseHold(IDLE, form(ship.seq, {}))).status).toBe("saved");
    expect((await A.addReviewNote(IDLE, form(ship.seq, { body: "Score has not come back yet." }))).status).toBe("saved");
    expect((await A.unshipProject(IDLE, form(ship.seq, { reason: "The fraud score never arrived, so it starts again." }))).status).toBe("saved");
    expect((await stored(ship.id)).status).toBe("draft");
  }, 60_000);

  test("the data migration moves a hardware ship parked before the fix to the second pass, and nothing else", async () => {
    const owner = await person("hardware");
    const parked = { status: "fraud-review", claimedBy: null, claimedAt: null, claimHeartbeatAt: null, firstPassBy: await reviewer(), firstPassAt: new Date() };
    const hardware = await project(owner, [], { ...parked, track: "Hardware" });
    const software = await project(owner, [], parked);
    const waiting = await project(owner, [], { track: "Hardware" });
    const sql = await Bun.file(new URL("../../prisma/migrations/20261224120000_parked_hardware_to_second_pass/migration.sql", import.meta.url)).text();
    await db().$executeRawUnsafe(sql);
    expect(await stored(hardware.id)).toMatchObject({ status: "second-pass", firstPassBy: reviewerId });
    expect((await stored(hardware.id)).statusChangedAt).not.toBeNull();
    expect((await stored(software.id)).status).toBe("fraud-review");
    expect((await stored(waiting.id)).status).toBe("in-review");
  }, 60_000);

  test("an update ship's verdict form claims what was approved before plus the new entries, as the platform counts it", async () => {
    const owner = await person("update");
    // Ten hours were logged and five approved (the total was lowered at the verdict), then twenty more were logged.
    const ship = await project(owner, [
      { authorId: owner, minutes: 600, status: "approved", reviewAction: "partial", keptMinutes: 480 },
      { authorId: owner, minutes: 1200 },
    ], { isUpdate: true, approvedMinutes: 300 });
    const { default: ReviewDetail } = await import("@/app/(reviewer)/reviewer/review/[id]/page");
    const stream = await renderToReadableStream(await ReviewDetail({ params: Promise.resolve({ id: String(ship.seq) }), searchParams: Promise.resolve({}) }));
    await stream.allReady;
    const html = await new Response(stream).text();
    const box = html.match(/<input[^>]*name="approvedHours"[^>]*>/)?.[0] ?? "";
    // The total that is sent is the approved hours plus the new ones; the box the reviewer types in holds only the new ones.
    expect(box).toContain('value="25"');
    expect(html).toMatch(/<input[^>]*max="20"[^>]*value="20"/);
    // The earlier ship's cut is not a cut on this one, so it asks for no reason.
    expect(html).not.toContain("deflated in journals");

    expect((await approve(ship.seq, { approvedHours: "20" })).status).toBe("saved");
    expect((await stored(ship.id)).firstPassMinutes).toBe(1200);
  }, 60_000);

  test("lowering a team ship's credited total takes XP from each author in proportion, not all from the owner", async () => {
    const owner = await person("total-owner");
    const mate = await person("total-mate");
    const ship = await project(owner, [{ authorId: owner, minutes: 600 }, { authorId: mate, minutes: 600 }]);
    await approveBothPasses(ship, { approvedHours: "10" });
    expect((await stored(ship.id)).approvedMinutes).toBe(600);
    expect([await progress(owner), await progress(mate)]).toEqual([300, 300]);

    // A later update counts in full: the earlier cut is not spread over it.
    await shipUpdate(ship.id, [{ authorId: mate, minutes: 600 }]);
    await approveBothPasses(ship);
    expect([await progress(owner), await progress(mate)]).toEqual([300, 900]);

    // Erasing the teammate takes their credited minutes off the ship, and leaves the owner theirs.
    const now = new Date();
    const request = await db().erasureRequest.create({ data: { personId: mate, status: "requested", requestedAt: new Date(now.getTime() - 60 * 86_400_000), scheduledFor: new Date(now.getTime() - 86_400_000) } });
    const { completeErasureRequest } = await import("./privacy-erasure");
    expect(await completeErasureRequest({ requestId: request.id, now, graceDays: 0 }, { removeMedia: async () => {} })).toBe(true);
    await db().erasureRequest.deleteMany({ where: { id: request.id } });
    expect((await stored(ship.id)).approvedMinutes).toBe(300);
    expect(await progress(owner)).toBe(300);
  }, 60_000);

  test("unshipping forgets an earlier total cut, so a fresh approval in full gives everyone their hours", async () => {
    const owner = await person("redo-owner");
    const mate = await person("redo-mate");
    const ship = await project(owner, [{ authorId: owner, minutes: 600 }, { authorId: mate, minutes: 600 }]);
    await approveBothPasses(ship, { approvedHours: "10" });
    expect((await A.unshipProject(IDLE, form(ship.seq, { reason: "The builder sends it again with the missing work." }))).status).toBe("saved");
    const now = new Date();
    await db().project.update({ where: { id: ship.id }, data: { status: "in-review", submittedAt: now, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now } });
    await approveBothPasses(ship);
    expect([await progress(owner), await progress(mate)]).toEqual([600, 600]);
  }, 60_000);

  test("an overturned ban proposal records the reviewer who overturned it, not the proposer, as the first pass", async () => {
    const owner = await person("overturn");
    const ship = await project(owner, [{ authorId: owner, minutes: 600 }]);
    const proposer = reviewerId;
    const reason = "Looks copied from another repository.";
    expect((await A.reviewVerdict(IDLE, form(ship.seq, { verdict: "ban", note: reason, auditNote: "" }))).status).toBe("saved");

    const other = await person("overturner");
    signIn(other);
    const now = new Date();
    await db().project.update({ where: { id: ship.id }, data: { claimedBy: other, claimedAt: now, claimHeartbeatAt: now } });
    expect((await approve(ship.seq)).status).toBe("saved");
    signIn(proposer);

    const row = await stored(ship.id);
    expect(row).toMatchObject({ status: "second-pass", proposedBanBy: null, firstPassBy: other, firstPassNote: NOTE, firstPassMinutes: 600 });
    const desk = await import("@/reviewer-dash/lib/db");
    const shown = (await desk.getProject(ship.seq))?.project;
    expect(shown).toMatchObject({ first_pass_verdict: "approved", first_pass_note: NOTE });
    expect(shown?.first_pass_by).toContain(other);
    expect(shown?.first_pass_by).not.toContain(proposer);
    // The final pass starts from the overturner's review, not from the ban proposal's.
    expect(await desk.getFirstPassAuditNote(ship.seq)).toBe(auditNote);
  }, 60_000);

  test("an owner can remove the admin marker, and removing a reviewer takes it too", async () => {
    await reviewer();
    const { grantAdmin } = await import("@/app/(reviewer)/reviewer/superadmin/bootstrap");
    const actions = await import("@/reviewer-dash/app/actions");
    const roles = async (personId: string) => (await db().roleGrant.findMany({ where: { personId }, select: { role: true }, orderBy: { role: "asc" } })).map((grant) => grant.role);
    const fields = (values: Record<string, string>) => {
      const data = new FormData();
      for (const [key, value] of Object.entries(values)) data.set(key, value);
      return data;
    };

    // Not expect().rejects: Bun blocks on that promise, and the database calls inside the action then never finish.
    const thrown = (action: Promise<void>) => action.then(() => "nothing", (error: Error) => error.message);

    const removed = await person("admin-reviewer");
    await db().roleGrant.create({ data: { personId: removed, role: "reviewer" } });
    await grantAdmin(removed);
    expect(await thrown(actions.removeReviewer(fields({ slackId: removed, reason: "No longer reviews for the programme." })))).toBe("NEXT_REDIRECT");
    expect(await roles(removed)).toEqual([]);

    const former = await person("admin-only");
    await grantAdmin(former);
    const { default: AdminsPage } = await import("@/app/(reviewer)/reviewer/admins/page");
    const stream = await renderToReadableStream(await AdminsPage({ searchParams: Promise.resolve({}) }));
    await stream.allReady;
    const html = await new Response(stream).text();
    expect(html).toContain("Admin markers");
    expect(html).toContain(`value="${former}"`);
    expect(await thrown(actions.removeAdminMarker(fields({ personId: former })))).toBe("NEXT_REDIRECT");
    expect(await roles(former)).toEqual([]);
    expect(await db().auditEvent.count({ where: { action: "superadmin.revoke", targetId: former, actorId: reviewerId } })).toBe(1);
  }, 60_000);

  test("asking for changes after the assigned reviewer's window ran out reserves the re-ship for whoever asked", async () => {
    const owner = await person("window");
    const assignee = await person("window-assignee");
    const actor = await reviewer();
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
    const askForChanges = async (over: Record<string, unknown>, isOwner: boolean) => {
      const ship = await project(owner, [{ authorId: owner, minutes: 600 }], { assignedTo: assignee, ...over });
      signIn(actor, { isOwner });
      expect((await A.reviewVerdict(IDLE, form(ship.seq, { verdict: "needs_changes", note: "The demo link does not open yet." }))).status).toBe("saved");
      return (await stored(ship.id)).assignedTo;
    };

    expect(await askForChanges({ reshippedAt: hoursAgo(80) }, false)).toBe(actor);
    // An owner who steps in while the window runs does not take the ship over.
    expect(await askForChanges({ reshippedAt: hoursAgo(1) }, true)).toBe(assignee);
    // The assignee passed it on in time: a second pass that took longer than the window leaves it theirs.
    const passed = { status: "second-pass", reshippedAt: hoursAgo(80), firstPassBy: assignee, firstPassAt: hoursAgo(79), firstPassMinutes: 600 };
    expect(await askForChanges(passed, true)).toBe(assignee);
  }, 60_000);
});
