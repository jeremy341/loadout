// Archive, reject and send back (project-shelf.ts) meeting the rest of the platform: the collaborator page, Explore and the Era
// feed, the parked section of the desk, holds, taking a ship back, and the share of a lowered verdict total. Real database; only
// the session, Next's cache, GitHub and the eligibility gate are stood in. Run with DATABASE_URL exported and --isolate.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { buildAuditNote } from "@/reviewer-dash/lib/auditNote";

const realSession = await import("./session");
const realEligibility = await import("./eligibility-gate");
const realReadme = await import("./readme-source");
const realCache = await import("next/cache");

type Viewer = { id: string; displayName: string; access: Record<string, unknown> };
let viewer: Viewer;
let builderId = "";
const builderViewer = async () => ({ id: builderId });
mock.module("next/cache", () => ({ ...realCache, revalidatePath: () => {} }));
mock.module("./session", () => ({ ...realSession, requireAccess: async () => viewer, requireWritableViewer: builderViewer, requireViewer: builderViewer, requireSandboxViewer: builderViewer }));
mock.module("./eligibility-gate", () => ({ ...realEligibility, admissionRefusal: async () => null, eligibilityRefusal: async () => null }));
mock.module("./readme-source", () => ({ ...realReadme, fetchGithubReadme: async () => Array.from({ length: 120 }, (_, n) => `word${n}`).join(" ") }));

const { db } = await import("./db");
const extras = await import("./desk-extras");
const review = await import("./review-actions");
const { submitShip, unsubmitShip } = await import("./ship-actions");
const { deleteProject } = await import("./actions");
const collaborators = await import("./collaborators-data");
const discover = await import("./discover-data");
const { eraContributions } = await import("./community-data");
const { readCurrentEraPoints } = await import("./era-points-data");
const { creditedProjects } = await import("./credited-progress-data");
const desk = await import("@/reviewer-dash/lib/db");

const RUN = `shelf-mix-${Date.now().toString(36)}`;
const IDLE = { status: "idle" } as const;
const REASON = "Checked the evidence on the project and the ledger before doing this.";
const BODY = "A journal entry with enough written text for the logged work, describing what was built and why it mattered. ".repeat(12);
const ERA = { LOADOUT_ERA_NAME: "Build Window", LOADOUT_ERA_STARTED_AT: "2026-01-01", LOADOUT_ERA_TARGET_POINTS: "1000" };
const people: string[] = [];
const projects: string[] = [];
let ownerId = "";

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: name, handle: `${RUN}-${name}-${people.length}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}
const owner = (): Viewer => ({ id: ownerId, displayName: "Owner", access: { isOwner: true, isReviewer: true, canSecondPass: true, canEditSubmission: false, reviewQueues: "both" } });

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}
const deskForm = (seq: number, fields: Record<string, string> = {}) => form({ ship: String(seq), reason: REASON, ...fields });

async function project(builder: string, over: Record<string, unknown> = {}, entries: { authorId: string; minutes: number }[] = [{ authorId: builder, minutes: 120 }]) {
  const now = new Date();
  const title = `Mix ${projects.length} ${RUN}`;
  const row = await db().project.create({
    data: {
      ownerId: builder, title, track: "Tools", status: "submitted", submittedAt: now, firstShippedAt: now,
      description: "A project description that is long enough for the ship check to accept it as written.", repoUrl: "https://github.com/example/shelf", demoUrl: "https://shelf.example.dev/demo", ...over,
    },
    select: { id: true, seq: true },
  });
  projects.push(row.id);
  for (const collaborator of new Set(entries.map((entry) => entry.authorId).filter((id) => id !== builder))) {
    await db().projectCollaborator.create({ data: { projectId: row.id, personId: collaborator, status: "accepted", invitedById: builder } });
  }
  for (const entry of entries) {
    await db().journalEntry.create({ data: { projectId: row.id, authorId: entry.authorId, title: "Work", body: BODY, hours: entry.minutes / 60 } });
  }
  return { ...row, title };
}

const stored = (id: string) => db().project.findUniqueOrThrow({ where: { id } });
const balance = async (personId: string) => (await db().ledgerEntry.aggregate({ where: { personId, status: "confirmed" }, _sum: { amountOre: true } }))._sum.amountOre ?? 0;
const archive = async (seq: number, on: boolean) => expect((await extras.setProjectArchived(IDLE, deskForm(seq, { archived: on ? "1" : "0" }))).status).toBe("saved");
const reject = async (seq: number, on: boolean) => expect((await extras.setProjectRejected(IDLE, deskForm(seq, { rejected: on ? "1" : "0" }))).status).toBe("saved");

const auditNote = buildAuditNote({
  "TECHNICAL FEATURES": "a concrete description of the features I checked",
  "DEFLATION REASON": "I lowered the hours because the commits were not descriptive",
  "AGE JUSTIFICATION": "Not applicable for this builder",
  NOTES: "Originality and technical depth were checked against the repo and demo",
});
// Both passes by the owner, optionally crediting fewer hours than the entries log.
async function approve(ship: { id: string; seq: number }, approvedHours?: string) {
  viewer = owner();
  for (const status of ["in-review", "second-pass"]) {
    const now = new Date();
    await db().project.update({ where: { id: ship.id }, data: { status, claimedBy: ownerId, claimedAt: now, claimHeartbeatAt: now } });
    const fields = { ship: String(ship.seq), verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote, ...(approvedHours ? { approvedHours } : {}) };
    expect(await review.reviewVerdict(IDLE, form(fields))).toMatchObject({ status: "saved" });
  }
}

describe.skipIf(!process.env.DATABASE_URL)("archive, reject and send back with the rest of the platform", () => {
  beforeAll(async () => {
    ownerId = await person("owner");
  });

  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { OR: [{ targetId: { in: [...projects, ...people] } }, { actorId: { in: people } }] } });
    await db().reviewPayout.deleteMany({ where: { projectId: { in: projects } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().projectBookmark.deleteMany({ where: { personId: { in: people } } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
    mock.restore();
  });

  test("an archived or rejected project leaves a collaborator's page, list and invites until restored", async () => {
    const builder = await person("lead");
    const mate = await person("mate");
    const invited = await person("invited");
    const ship = await project(builder, {}, [{ authorId: builder, minutes: 60 }, { authorId: mate, minutes: 60 }]);
    await db().projectCollaborator.create({ data: { projectId: ship.id, personId: invited, status: "invited", invitedById: builder } });
    viewer = owner();
    const seen = async () => ({
      joined: (await collaborators.listCollaborationsFor(mate)).map((row) => row.projectId),
      page: (await collaborators.collaborationFor(mate, ship.id))?.status ?? null,
      invites: (await collaborators.listInvitesFor(invited)).map((row) => row.projectId),
      invitePage: (await collaborators.collaborationFor(invited, ship.id))?.status ?? null,
    });
    const listed = { joined: [ship.id], page: "accepted", invites: [ship.id], invitePage: "invited" };
    const gone = { joined: [], page: null, invites: [], invitePage: null };
    expect(await seen()).toEqual(listed);

    await archive(ship.seq, true);
    expect(await seen()).toEqual(gone);
    await archive(ship.seq, false);
    await reject(ship.seq, true);
    expect(await seen()).toEqual(gone);
    await reject(ship.seq, false);
    expect(await seen()).toEqual(listed);
  });

  test("it also leaves search, saved projects, the newest rail and both Era feeds", async () => {
    const reader = await person("reader");
    const builder = await person("era");
    // Newer than anything another test leaves behind, so it heads the feeds.
    const later = new Date(Date.UTC(2099, 5, 1));
    const ship = await project(builder, { status: "approved", approvedMinutes: 120, statusChangedAt: later, createdAt: later });
    await db().projectBookmark.create({ data: { personId: reader, projectId: ship.id } });
    viewer = owner();
    const places = async () => ({
      search: (await discover.searchProjects(reader, { q: ship.title, limit: 30 })).rows.filter((row) => row.id === ship.id).length,
      saved: (await discover.listBookmarks(reader)).length,
      newest: (await discover.discoverRails(reader)).newest.some((row) => row.id === ship.id),
      feed: (await eraContributions(reader)).latest.some((row) => row.id === ship.id),
      points: (await readCurrentEraPoints(reader, ERA))!.latest.some((row) => row.id === ship.id),
    });
    const shown = { search: 1, saved: 1, newest: true, feed: true, points: true };
    const hidden = { search: 0, saved: 0, newest: false, feed: false, points: false };
    expect(await places()).toEqual(shown);
    await archive(ship.seq, true);
    expect(await places()).toEqual(hidden);
    await archive(ship.seq, false);
    await reject(ship.seq, true);
    expect(await places()).toEqual(hidden);
    await reject(ship.seq, false);
    expect(await places()).toEqual(shown);
  });

  test("a parked ship that is rejected or archived leaves the desk's parked section", async () => {
    const ship = await project(await person("parked"), { status: "fraud-review", firstPassBy: ownerId, firstPassAt: new Date(), firstPassMinutes: 120 });
    viewer = owner();
    const parked = async () => (await desk.listSecondReviewProjects(undefined, undefined, { includeClaimed: true })).some((row) => row.id === ship.seq);
    expect(await parked()).toBe(true);
    await reject(ship.seq, true);
    expect(await parked()).toBe(false);
    await reject(ship.seq, false);
    await archive(ship.seq, true);
    expect(await parked()).toBe(false);
    await archive(ship.seq, false);
    expect(await parked()).toBe(true);
  });

  test("a held project that is then rejected still can't be taken back or deleted by its builder", async () => {
    builderId = await person("held");
    const ship = await project(builderId, { heldAt: new Date(), heldBy: ownerId, holdReason: "checking" });
    viewer = owner();
    await reject(ship.seq, true);
    const held = { status: "error", message: expect.stringContaining("on hold") };
    expect(await unsubmitShip(IDLE, form({ projectId: ship.id }))).toMatchObject(held);
    expect(await deleteProject(IDLE, form({ id: ship.id, confirm: ship.title }))).toMatchObject(held);
    // A waiting ship that is rejected opens for fixing.
    expect(await stored(ship.id)).toMatchObject({ status: "needs-changes" });

    // Shipping it again ends the rejection, not the hold, so the same two refusals still apply.
    const shipped = form({ projectId: ship.id, attested: "on", changeNote: "Fixed everything the rejection named, then checked the build and the demo again from a clean start before shipping." });
    expect(await submitShip(IDLE, shipped)).toMatchObject({ status: "saved" });
    expect(await stored(ship.id)).toMatchObject({ rejectedAt: null, heldBy: ownerId, holdReason: "checking" });
    expect(await unsubmitShip(IDLE, form({ projectId: ship.id }))).toMatchObject(held);
    expect(await deleteProject(IDLE, form({ id: ship.id, confirm: ship.title }))).toMatchObject(held);
  });

  test("a rejected resubmission shipped again and taken back lists the changes again", async () => {
    builderId = await person("again");
    const ship = await project(builderId, { status: "needs-changes", reviewNote: "Add the wiring diagram.", reviewReason: "readme" });
    await db().auditEvent.create({ data: { actorId: ownerId, action: "review.verdict", targetType: "project", targetId: ship.id, reason: "Add the wiring diagram.", after: { verdict: "needs_changes" } } });
    viewer = owner();
    await reject(ship.seq, true);
    const shipped = form({ projectId: ship.id, attested: "on", changeNote: "Added the wiring diagram, labelled every connection on it and fixed the other things the rejection named." });
    expect(await submitShip(IDLE, shipped)).toMatchObject({ status: "saved" });
    expect(await stored(ship.id)).toMatchObject({ status: "submitted", rejectedAt: null, reviewNote: "Add the wiring diagram." });
    expect(await unsubmitShip(IDLE, form({ projectId: ship.id }))).toMatchObject({ status: "saved" });
    expect(await stored(ship.id)).toMatchObject({ status: "needs-changes", reviewNote: "Add the wiring diagram." });
  });

  for (const undo of ["send back", "unship"] as const) {
    test(`${undo} forgets each entry's share of a lowered total, so a full approval credits the team in full`, async () => {
      const builder = await person("cut-lead");
      const mate = await person("cut-mate");
      const ship = await project(builder, {}, [{ authorId: builder, minutes: 600 }, { authorId: mate, minutes: 300 }]);
      const credit = async (personId: string) => (await creditedProjects(db(), personId)).reduce((sum, row) => sum + row.approvedMinutes, 0);
      const cuts = async () => (await db().journalEntry.findMany({ where: { projectId: ship.id }, orderBy: { hours: "desc" }, select: { totalCutMinutes: true } })).map((row) => row.totalCutMinutes);
      await approve(ship, "10");
      expect(await cuts()).toEqual([200, 100]);
      expect([await credit(builder), await credit(mate)]).toEqual([400, 200]);

      viewer = owner();
      const result = undo === "send back" ? await review.sendBackToReview(IDLE, deskForm(ship.seq)) : await review.unshipProject(IDLE, deskForm(ship.seq));
      expect(result).toMatchObject({ status: "saved" });
      expect(await cuts()).toEqual([0, 0]);
      expect([await balance(builder), await balance(mate)]).toEqual([0, 0]);

      await approve(ship);
      expect(await stored(ship.id)).toMatchObject({ approvedMinutes: 900 });
      expect([await credit(builder), await credit(mate)]).toEqual([600, 300]);
      expect([await balance(builder), await balance(mate)]).toEqual([100, 50]);
    });
  }
});
