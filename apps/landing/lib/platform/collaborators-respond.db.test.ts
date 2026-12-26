import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { respondToInvite } from "./collaborators-data";
import { settledOrBlocked, transactionBackendPid } from "./lock-waits.test-helper";

const RUN = `respond-${Date.now().toString(36)}`;
const personIds: string[] = [];
let projectId = "";
let inviteeId = "";

describe.skipIf(!process.env.DATABASE_URL)("collaborator invites to a banned project", () => {
  beforeAll(async () => {
    const owner = await db().person.create({ data: { email: `${RUN}-owner@example.test`, displayName: "Audit owner" }, select: { id: true } });
    const invitee = await db().person.create({ data: { email: `${RUN}-invitee@example.test`, displayName: "Audit invitee" }, select: { id: true } });
    personIds.push(owner.id, invitee.id);
    inviteeId = invitee.id;
    const project = await db().project.create({
      data: { ownerId: owner.id, title: `Audit banned ${RUN}`, track: "Tools", status: "banned", bannedAt: new Date() },
      select: { id: true },
    });
    projectId = project.id;
    await db().projectCollaborator.create({ data: { projectId, personId: invitee.id, invitedById: owner.id, status: "invited" } });
  });

  afterAll(async () => {
    if (projectId) await db().project.deleteMany({ where: { id: projectId } });
    if (personIds.length) await db().person.deleteMany({ where: { id: { in: personIds } } });
  });

  test("an invitee cannot accept an invite to a banned project", async () => {
    const result = await respondToInvite(inviteeId, projectId, "accept");
    expect(result.ok).toBe(false);
    expect((await db().projectCollaborator.findUnique({ where: { projectId_personId: { projectId, personId: inviteeId } } }))?.status).toBe("invited");
  });

  test("a ban that commits while the accept is being written still refuses it", async () => {
    const open = await db().project.create({
      data: { ownerId: personIds[0], title: `Audit racing ${RUN}`, track: "Tools", status: "draft" },
      select: { id: true },
    });
    await db().projectCollaborator.create({ data: { projectId: open.id, personId: inviteeId, invitedById: personIds[0], status: "invited" } });
    let pending: ReturnType<typeof respondToInvite> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.project.update({ where: { id: open.id }, data: { status: "banned", bannedAt: new Date() } });
      pending = respondToInvite(inviteeId, open.id, "accept");
      await settledOrBlocked(pending, 1, blockerPid);
    });
    expect((await pending)?.ok).toBe(false);
    const row = await db().projectCollaborator.findUnique({ where: { projectId_personId: { projectId: open.id, personId: inviteeId } } });
    await db().project.delete({ where: { id: open.id } });
    expect(row?.status).toBe("invited");
  });

  // The list of invites hides these (collaborators-data.ts openInvite); a page loaded before the change still has the button.
  test.each([
    ["an archived project", { archivedAt: new Date() }, null],
    ["a rejected project", { rejectedAt: new Date() }, null],
    ["a banned owner's project", {}, { bannedAt: new Date() }],
  ])("an invitee cannot accept an invite to %s", async (_label, shelf, ownerChange) => {
    const ownerId = personIds[0];
    const closed = await db().project.create({
      data: { ownerId, title: `Audit closed ${RUN}`, track: "Tools", status: "draft", ...shelf },
      select: { id: true },
    });
    await db().projectCollaborator.create({ data: { projectId: closed.id, personId: inviteeId, invitedById: ownerId, status: "invited" } });
    if (ownerChange) await db().person.update({ where: { id: ownerId }, data: ownerChange });
    const result = await respondToInvite(inviteeId, closed.id, "accept");
    const row = await db().projectCollaborator.findUnique({ where: { projectId_personId: { projectId: closed.id, personId: inviteeId } } });
    if (ownerChange) await db().person.update({ where: { id: ownerId }, data: { bannedAt: null } });
    await db().project.delete({ where: { id: closed.id } });
    expect(result.ok).toBe(false);
    expect(row?.status).toBe("invited");
  });

  test("an invitee can still decline it", async () => {
    const result = await respondToInvite(inviteeId, projectId, "decline");
    expect(result.ok).toBe(true);
    expect((await db().projectCollaborator.findUnique({ where: { projectId_personId: { projectId, personId: inviteeId } } }))?.status).toBe("declined");
  });
});
