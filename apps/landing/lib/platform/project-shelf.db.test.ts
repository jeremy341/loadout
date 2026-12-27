// Archive, reject, restore and send back to review against a real database: who may do them, what a shelved project refuses, what
// shipping again clears and what a send back does to the Ore. Only the session, Next's cache, GitHub and the eligibility gate are
// stood in. Run with DATABASE_URL exported and --isolate (the module mocks are process-wide).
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
const { submitShip } = await import("./ship-actions");
const desk = await import("@/reviewer-dash/lib/db");

const RUN = `shelf-${Date.now().toString(36)}`;
const IDLE = { status: "idle" } as const;
const REASON = "Checked the evidence on the project and the ledger before doing this.";
const BODY = "A journal entry with enough written text for the logged work, describing what was built and why it mattered. ".repeat(12);
const people: string[] = [];
const projects: string[] = [];
let ownerId = "";
let reviewerId = "";

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}
const staff = (id: string, over: Record<string, unknown> = {}): Viewer => ({
  id,
  displayName: "Reviewer",
  access: { isOwner: false, isReviewer: true, canSecondPass: false, canEditSubmission: false, reviewQueues: "both", ...over },
});
const owner = () => staff(ownerId, { isOwner: true, canSecondPass: true });

function form(seq: number, fields: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("ship", String(seq));
  data.set("reason", REASON);
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

async function project(builder: string, over: Record<string, unknown> = {}, entries: { authorId: string; minutes: number }[] = [{ authorId: builder, minutes: 120 }]) {
  const now = new Date();
  const row = await db().project.create({
    data: {
      ownerId: builder, title: `Shelf ${projects.length} ${RUN}`.slice(0, 60), track: "Tools", status: "submitted", submittedAt: now, firstShippedAt: now,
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
  return row;
}

const stored = (id: string) => db().project.findUniqueOrThrow({ where: { id } });
const balance = async (personId: string) => (await db().ledgerEntry.aggregate({ where: { personId, status: "confirmed" }, _sum: { amountOre: true } }))._sum.amountOre ?? 0;

const auditNote = buildAuditNote({
  "TECHNICAL FEATURES": "a concrete description of the features I checked",
  "DEFLATION REASON": "I lowered the hours because the commits were not descriptive",
  "AGE JUSTIFICATION": "Not applicable for this builder",
  NOTES: "Originality and technical depth were checked against the repo and demo",
});
async function claimAs(projectId: string, status: "in-review" | "second-pass") {
  const now = new Date();
  await db().project.update({ where: { id: projectId }, data: { status, claimedBy: ownerId, claimedAt: now, claimHeartbeatAt: now } });
}
// Both passes by the owner.
async function approve(ship: { id: string; seq: number }) {
  viewer = owner();
  const verdict = () => review.reviewVerdict(IDLE, form(ship.seq, { verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote }));
  await claimAs(ship.id, "in-review");
  expect((await verdict()).status).toBe("saved");
  await claimAs(ship.id, "second-pass");
  expect((await verdict()).status).toBe("saved");
}

describe.skipIf(!process.env.DATABASE_URL)("archive, reject and send back", () => {
  beforeAll(async () => {
    ownerId = await person("owner");
    reviewerId = await person("reviewer");
  });

  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { OR: [{ targetId: { in: [...projects, ...people] } }, { actorId: { in: people } }] } });
    await db().reviewPayout.deleteMany({ where: { projectId: { in: projects } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("only an owner, and never on their own or a team project", async () => {
    const builder = await person("builder");
    const other = await project(builder, { status: "approved" });
    const own = await project(ownerId, { status: "approved" });
    const team = await project(builder, { status: "approved" }, [{ authorId: builder, minutes: 60 }, { authorId: ownerId, minutes: 60 }]);
    const moves = [
      (seq: number) => extras.setProjectArchived(IDLE, form(seq, { archived: "1" })),
      (seq: number) => extras.setProjectRejected(IDLE, form(seq, { rejected: "1" })),
      (seq: number) => review.sendBackToReview(IDLE, form(seq)),
    ];
    for (const move of moves) {
      viewer = staff(reviewerId, { canSecondPass: true });
      expect((await move(other.seq)).status).toBe("error");
      viewer = owner();
      expect((await move(own.seq)).status).toBe("error");
      expect((await move(team.seq)).status).toBe("error");
    }
    for (const row of [other, own, team]) expect(await stored(row.id)).toMatchObject({ status: "approved", archivedAt: null, rejectedAt: null, revertedAt: null });
    expect(await db().auditEvent.count({ where: { targetId: { in: [other.id, own.id, team.id] } } })).toBe(0);
  });

  test("a short reason is refused", async () => {
    const ship = await project(await person("short"));
    viewer = owner();
    expect((await extras.setProjectArchived(IDLE, form(ship.seq, { archived: "1", reason: "no" }))).status).toBe("error");
    expect((await stored(ship.id)).archivedAt).toBeNull();
  });

  test("an archived or rejected project can't be claimed or decided, and leaves the queue until restored", async () => {
    const archived = await project(await person("arch"));
    const rejected = await project(await person("rej"));
    viewer = owner();
    expect((await extras.setProjectArchived(IDLE, form(archived.seq, { archived: "1" }))).status).toBe("saved");
    expect((await extras.setProjectRejected(IDLE, form(rejected.seq, { rejected: "1" }))).status).toBe("saved");

    const queue = async () => (await desk.listShippedProjects(undefined, undefined, { includeClaimed: true })).map((row) => row.id);
    expect((await queue()).filter((id) => id === archived.seq || id === rejected.seq)).toEqual([]);

    for (const ship of [archived, rejected]) {
      expect((await review.claimShip(IDLE, form(ship.seq))).status).toBe("error");
      expect((await review.pickUpShip(IDLE, form(ship.seq))).status).toBe("error");
      // Even with a claim still standing from before, the verdict is refused.
      await claimAs(ship.id, "in-review");
      expect((await review.reviewVerdict(IDLE, form(ship.seq, { verdict: "approve", note: "Looks good to me.", auditNote }))).status).toBe("error");
      expect((await review.placeHold(IDLE, form(ship.seq))).status).toBe("error");
    }

    expect((await extras.setProjectRejected(IDLE, form(rejected.seq, { rejected: "0" }))).status).toBe("saved");
    expect(await stored(rejected.id)).toMatchObject({ rejectedAt: null, rejectReason: null, rejectBy: null });
    expect((await db().auditEvent.findMany({ where: { targetId: rejected.id }, orderBy: { createdAt: "asc" }, select: { action: true } })).map((row) => row.action)).toEqual(["review.reject", "review.restore"]);
  });

  test("a rejected project can be shipped again, which clears the rejection", async () => {
    builderId = await person("reship");
    const ship = await project(builderId, { status: "approved", approvedMinutes: 120, isUpdate: true }, [{ authorId: builderId, minutes: 360 }]);
    viewer = owner();
    expect((await extras.setProjectRejected(IDLE, form(ship.seq, { rejected: "1" }))).status).toBe("saved");
    expect(await stored(ship.id)).toMatchObject({ status: "approved", rejectReason: REASON, rejectBy: ownerId });

    const data = new FormData();
    data.set("projectId", ship.id);
    data.set("attested", "on");
    data.set("changeNote", "Fixed what the rejection said and added the missing part of the work.");
    const result = await submitShip(IDLE, data);
    expect(result).toMatchObject({ status: "saved" });
    expect(await stored(ship.id)).toMatchObject({ status: "submitted", rejectedAt: null, rejectReason: null, rejectBy: null, isUpdate: false });
  });

  test("rejecting a waiting ship opens it for fixing, and restoring an untouched one puts it back where it was", async () => {
    const ship = await project(await person("opens"), { status: "second-pass", firstPassMinutes: 60 });
    viewer = owner();
    expect((await extras.setProjectRejected(IDLE, form(ship.seq, { rejected: "1" }))).status).toBe("saved");
    expect(await stored(ship.id)).toMatchObject({ status: "needs-changes", firstPassMinutes: 60, reviewNote: REASON });
    expect((await extras.setProjectRejected(IDLE, form(ship.seq, { rejected: "0" }))).status).toBe("saved");
    expect(await stored(ship.id)).toMatchObject({ status: "second-pass", rejectedAt: null, reviewNote: null });
  });

  test("restoring a rejected ship the builder has changed sends it to a new first pass", async () => {
    const ship = await project(await person("changed"), { status: "second-pass", firstPassMinutes: 60 });
    viewer = owner();
    expect((await extras.setProjectRejected(IDLE, form(ship.seq, { rejected: "1" }))).status).toBe("saved");
    await db().project.update({ where: { id: ship.id }, data: { description: "Rewritten after the rejection." } });
    expect((await extras.setProjectRejected(IDLE, form(ship.seq, { rejected: "0" }))).status).toBe("saved");
    expect(await stored(ship.id)).toMatchObject({ status: "submitted", firstPassMinutes: null });
  });

  test("restoring after the journal changed drops the old decisions, and a deleted entry counts as a change", async () => {
    const builder = await person("decided");
    const ship = await project(builder, { status: "second-pass", firstPassMinutes: 60 }, [{ authorId: builder, minutes: 120 }, { authorId: builder, minutes: 60 }]);
    await db().journalEntry.updateMany({ where: { projectId: ship.id }, data: { reviewAction: "approve-all" } });
    viewer = owner();
    expect((await extras.setProjectRejected(IDLE, form(ship.seq, { rejected: "1" }))).status).toBe("saved");
    const gone = await db().journalEntry.findFirstOrThrow({ where: { projectId: ship.id } });
    await db().journalEntry.delete({ where: { id: gone.id } });
    expect((await extras.setProjectRejected(IDLE, form(ship.seq, { rejected: "0" }))).status).toBe("saved");
    expect(await stored(ship.id)).toMatchObject({ status: "submitted", firstPassMinutes: null });
    expect((await db().journalEntry.findMany({ where: { projectId: ship.id } })).map((entry) => entry.reviewAction)).toEqual([null]);
  });

  test("rejecting a ship that passed its first pass and shipping it again does not leave its pending Ore behind", async () => {
    builderId = await person("pending");
    const ship = await project(builderId);
    const pending = async () => (await db().ledgerEntry.aggregate({ where: { personId: builderId, status: "pending" }, _sum: { amountOre: true } }))._sum.amountOre ?? 0;
    const firstPass = async () => {
      viewer = owner();
      await claimAs(ship.id, "in-review");
      expect((await review.reviewVerdict(IDLE, form(ship.seq, { verdict: "approve", note: "Approved after reviewing the repo and demo.", auditNote }))).status).toBe("saved");
    };
    await firstPass();
    const once = await pending();
    expect(once).toBeGreaterThan(0);

    expect((await extras.setProjectRejected(IDLE, form(ship.seq, { rejected: "1" }))).status).toBe("saved");
    const data = new FormData();
    data.set("projectId", ship.id);
    data.set("attested", "on");
    data.set("changeNote", "Fixed what the rejection said, added the missing part of the work and checked the build and the demo again.");
    expect(await submitShip(IDLE, data)).toMatchObject({ status: "saved" });
    expect(await pending()).toBe(0);

    await firstPass();
    expect(await pending()).toBe(once);
  });

  test("send back takes the Ore from every credited person, goes to the front, and approving again pays once", async () => {
    const builder = await person("lead");
    const mate = await person("mate");
    const ship = await project(builder, {}, [{ authorId: builder, minutes: 600 }, { authorId: mate, minutes: 300 }]);
    await approve(ship);
    expect([await balance(builder), await balance(mate)]).toEqual([100, 50]);
    await db().ledgerEntry.create({ data: { personId: builder, amountOre: -70, status: "confirmed", kind: "shop_purchase", reason: "Test spend", confirmedAt: new Date() } });

    // An older ship already waiting stays behind the one sent back.
    const waiting = await project(await person("waiting"), { submittedAt: new Date(Date.now() - 30 * 86_400_000) });
    viewer = owner();
    const result = await review.sendBackToReview(IDLE, form(ship.seq));
    expect(result.status).toBe("saved");
    expect(result.status === "saved" ? result.message : "").toContain("70 Ore");
    const row = await stored(ship.id);
    expect(row).toMatchObject({ status: "submitted", approvedMinutes: 0 });
    expect(row.revertedAt).not.toBeNull();
    // What was spent stays spent: the balance never goes below zero.
    expect([await balance(builder), await balance(mate)]).toEqual([0, 0]);
    const order = (await desk.listShippedProjects(undefined, undefined, { includeClaimed: true })).map((item) => item.id);
    expect(order.indexOf(ship.seq)).toBeLessThan(order.indexOf(waiting.seq));
    expect((await desk.listReviewAuditsForProject(ship.seq)).map((item) => item.verdict)).toContain("reverted");

    await approve(ship);
    // The 70 Ore that could not be taken back still counts as paid, so only the 30 that was is paid again.
    expect([await balance(builder), await balance(mate)]).toEqual([30, 50]);
    expect(await stored(ship.id)).toMatchObject({ status: "approved", approvedMinutes: 900, revertedAt: null });
  });
});
