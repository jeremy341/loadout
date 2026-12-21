// Bans and ban proposals against the real database: the races between a staff write and the automatic release of an expired ban,
// a double submitted proposal, and the desk's proposed bans on a project decided from the moderation pages.
import { afterAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { settledOrBlocked } from "./lock-waits.test-helper";
import { decideBanProposal, listBanProposalRows, proposeBan, releaseExpiredBan } from "./moderation-data";
import { numericIdFor } from "./moderation-rules";

const RUN = `modrace${Date.now().toString(36)}`;
const people: string[] = [];
const projects: string[] = [];
const REASON = "Copied another builder's repository and presented it as their own.";

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

const owner = (personId: string) => ({ personId, isOwner: true, isReviewer: true, canSecondPass: true }) as never;
const finalReviewer = (personId: string) => ({ personId, isOwner: false, isReviewer: true, canSecondPass: true }) as never;

// A ship the review desk has proposed a ban on, waiting at the second pass.
async function flaggedProject(ownerId: string, proposerId: string, flaggedAt = new Date()): Promise<string> {
  const row = await db().project.create({
    data: {
      ownerId, title: `Flagged ${RUN}`, track: "Tools", status: "second-pass", submittedAt: flaggedAt,
      proposedBanBy: proposerId, proposedBanReason: REASON, statusChangedAt: flaggedAt,
    },
    select: { id: true },
  });
  projects.push(row.id);
  return row.id;
}

const projectNumber = (projectId: string) => numericIdFor("project-proposal", projectId);

describe.skipIf(!process.env.DATABASE_URL)("bans and ban proposals in the database", () => {
  afterAll(async () => {
    const ids = [...people];
    await db().banProposal.deleteMany({ where: { OR: [{ personId: { in: ids } }, { projectId: { in: projects } }] } });
    await db().ban.deleteMany({ where: { personId: { in: ids } } });
    await db().modAction.deleteMany({ where: { OR: [{ personId: { in: ids } }, { actorId: { in: ids } }] } });
    await db().auditEvent.deleteMany({ where: { OR: [{ targetId: { in: ids } }, { actorId: { in: ids } }] } });
    if (projects.length) await db().project.deleteMany({ where: { id: { in: projects } } });
    if (ids.length) await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  test("a ban made while an expired one is being released is never cleared", async () => {
    const staff = await person("staff");
    const builder = await person("builder");
    const longAgo = new Date(Date.now() - 10 * 86_400_000);
    await db().ban.create({ data: { personId: builder, bannedById: staff, reason: REASON, createdAt: longAgo, expiresAt: new Date(Date.now() - 86_400_000) } });
    await db().person.update({ where: { id: builder }, data: { bannedAt: longAgo, banReason: REASON } });
    let release: Promise<boolean> | undefined;
    // A staff ban holds the person's row while it writes; the release starts in the middle of it.
    await db().$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${builder} FOR UPDATE`;
      release = releaseExpiredBan(builder);
      await settledOrBlocked(release);
      await tx.ban.create({ data: { personId: builder, bannedById: staff, reason: REASON } });
      await tx.person.update({ where: { id: builder }, data: { bannedAt: new Date(), banReason: REASON } });
    });
    expect(await release).toBe(false);
    expect((await db().person.findUniqueOrThrow({ where: { id: builder }, select: { bannedAt: true } })).bannedAt).not.toBeNull();
  });

  test("an expired ban with nothing else open is still released", async () => {
    const staff = await person("staff");
    const builder = await person("builder");
    await db().ban.create({ data: { personId: builder, bannedById: staff, reason: REASON, expiresAt: new Date(Date.now() - 1000) } });
    await db().person.update({ where: { id: builder }, data: { bannedAt: new Date(Date.now() - 86_400_000), banReason: REASON } });
    expect(await releaseExpiredBan(builder)).toBe(true);
    expect((await db().person.findUniqueOrThrow({ where: { id: builder }, select: { bannedAt: true } })).bannedAt).toBeNull();
  });

  test("a double submitted proposal leaves one open proposal", async () => {
    const reviewer = await person("reviewer");
    const builder = await person("builder");
    const propose = () => proposeBan({ access: owner(reviewer), actorId: reviewer, subjectId: builder, ownerEmails: [], reason: REASON, days: 7 });
    let both: Promise<Awaited<ReturnType<typeof propose>>[]> | undefined;
    // Both clicks arrive together while something else holds the builder's row: unlocked, both pass their checks before either writes.
    await db().$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${builder} FOR UPDATE`;
      both = Promise.all([propose(), propose()]);
      await settledOrBlocked(both, 2);
    });
    const results = await both!;
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await db().banProposal.count({ where: { personId: builder, status: "open" } })).toBe(1);
  });

  test("a second desk proposal on a project, after the first was overturned, is listed and can be decided", async () => {
    const proposer = await person("proposer");
    const decider = await person("owner");
    const builder = await person("builder");
    const projectId = await flaggedProject(builder, proposer, new Date(Date.now() - 60_000));
    const overturned = await decideBanProposal({ access: owner(decider), actorId: decider, ownerEmails: [], proposalNumber: projectNumber(projectId), decision: "overturn", note: "Not enough evidence." });
    expect(overturned.ok).toBe(true);
    // The desk proposes again later.
    await db().project.update({ where: { id: projectId }, data: { status: "second-pass", proposedBanBy: proposer, proposedBanReason: REASON, statusChangedAt: new Date() } });
    const open = await listBanProposalRows({ status: "open" });
    expect(open.some((row) => row.id === projectNumber(projectId))).toBe(true);
    const confirmed = await decideBanProposal({ access: owner(decider), actorId: decider, ownerEmails: [], proposalNumber: projectNumber(projectId), decision: "confirm", note: "" });
    expect(confirmed.ok).toBe(true);
    expect((await db().project.findUniqueOrThrow({ where: { id: projectId }, select: { status: true } })).status).toBe("banned");
    expect(await db().banProposal.count({ where: { projectId } })).toBe(2);
  });

  test("a collaborator or an invitee with second-pass access cannot decide a ban proposal on their own team's project", async () => {
    const proposer = await person("proposer");
    const builder = await person("builder");
    const mate = await person("mate");
    const invitee = await person("invitee");
    const projectId = await flaggedProject(builder, proposer);
    await db().projectCollaborator.create({ data: { projectId, personId: mate, status: "accepted", invitedById: builder } });
    await db().projectCollaborator.create({ data: { projectId, personId: invitee, status: "invited", invitedById: builder } });
    for (const member of [mate, invitee]) {
      const result = await decideBanProposal({ access: finalReviewer(member), actorId: member, ownerEmails: [], proposalNumber: projectNumber(projectId), decision: "overturn", note: "Fine." });
      expect(result.ok).toBe(false);
    }
    expect((await db().project.findUniqueOrThrow({ where: { id: projectId }, select: { proposedBanBy: true } })).proposedBanBy).toBe(proposer);
    expect(await db().banProposal.count({ where: { projectId } })).toBe(0);
  });

  for (const decision of ["confirm", "overturn"] as const) {
    test(`a desk decision that lands first is not overwritten by a ${decision} from the moderation pages`, async () => {
      const proposer = await person("proposer");
      const decider = await person("owner");
      const builder = await person("builder");
      const projectId = await flaggedProject(builder, proposer);
      let decided: ReturnType<typeof decideBanProposal> | undefined;
      // The desk approves the ship while the moderation decision waits on the proposal's lock.
      await db().$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ban-proposal:${projectId}`}))`;
        decided = decideBanProposal({ access: owner(decider), actorId: decider, ownerEmails: [], proposalNumber: projectNumber(projectId), decision, note: "" });
        await settledOrBlocked(decided);
        await tx.project.update({ where: { id: projectId }, data: { status: "approved", proposedBanBy: null, proposedBanReason: null, statusChangedAt: new Date() } });
      });
      const result = await decided!;
      expect(result.ok).toBe(false);
      const after = await db().project.findUniqueOrThrow({ where: { id: projectId }, select: { status: true, bannedAt: true } });
      expect(after).toEqual({ status: "approved", bannedAt: null });
      expect(await db().ban.count({ where: { personId: builder } })).toBe(0);
      expect(await db().banProposal.count({ where: { projectId } })).toBe(0);
    });
  }
});
