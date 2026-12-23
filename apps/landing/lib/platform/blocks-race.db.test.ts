// A block removes the follows and pending invites between two builders. These check that one written at the same moment cannot survive it.
import { afterAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { blockBuilder, isBlockedEitherWay } from "./blocks-data";
import { inviteCollaborator } from "./collaborators-data";
import { followBuilder } from "./follows-data";
import { settledOrBlocked, transactionBackendPid } from "./lock-waits.test-helper";

const RUN = `blockrace${Date.now().toString(36)}`;
const personIds: string[] = [];

async function builder(suffix: string) {
  const person = await db().person.create({
    data: { email: `${RUN}-${suffix}@example.test`, displayName: `Audit ${suffix}`, handle: `${RUN}${suffix}` },
    select: { id: true, handle: true },
  });
  personIds.push(person.id);
  return { id: person.id, handle: person.handle! };
}

class Rollback extends Error {}

describe.skipIf(!process.env.DATABASE_URL)("a block against a write between the same two builders", () => {
  let projectId = "";

  afterAll(async () => {
    if (projectId) await db().project.deleteMany({ where: { id: projectId } });
    if (personIds.length) await db().person.deleteMany({ where: { id: { in: personIds } } });
  });

  test("leaves no pending collaborator invite", async () => {
    const owner = await builder("owner");
    const invitee = await builder("invitee");
    projectId = (await db().project.create({ data: { ownerId: owner.id, title: `Audit ${RUN}`, track: "Tools", status: "draft" }, select: { id: true } })).id;
    let invited: Promise<unknown> | undefined;
    let blocking: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      // The invite has checked for a block and waits on the project row when the block arrives.
      await tx.$queryRaw`SELECT "id" FROM "Project" WHERE "id" = ${projectId} FOR UPDATE`;
      invited = inviteCollaborator(owner.id, projectId, invitee.handle);
      await settledOrBlocked(invited, 1, blockerPid);
      blocking = blockBuilder(invitee.id, owner.handle);
      await settledOrBlocked(blocking, 2, blockerPid);
    });
    await Promise.all([invited, blocking]);
    expect(await db().projectCollaborator.count({ where: { projectId, personId: invitee.id, status: "invited" } })).toBe(0);
    expect(await isBlockedEitherWay(owner.id, invitee.id)).toBe(true);
  });

  test("leaves no follow", async () => {
    const viewer = await builder("viewer");
    const target = await builder("target");
    let followed: Promise<unknown> | undefined;
    let blocking: Promise<unknown> | undefined;
    await db()
      .$transaction(async (tx) => {
        const blockerPid = await transactionBackendPid(tx);
        // An uncommitted copy of the same follow holds the real one at its insert. Rolling back lets it through.
        await tx.follow.create({ data: { followerId: viewer.id, followeeId: target.id } });
        followed = followBuilder(viewer.id, target.handle);
        await settledOrBlocked(followed, 1, blockerPid);
        blocking = blockBuilder(target.id, viewer.handle);
        await settledOrBlocked(blocking, 2, blockerPid);
        throw new Rollback();
      })
      .catch((error: unknown) => {
        if (!(error instanceof Rollback)) throw error;
      });
    await Promise.all([followed, blocking]);
    expect(await db().follow.count({ where: { followerId: viewer.id, followeeId: target.id } })).toBe(0);
    expect(await isBlockedEitherWay(viewer.id, target.id)).toBe(true);
  });
});
