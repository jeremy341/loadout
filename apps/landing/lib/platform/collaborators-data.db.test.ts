import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { inviteCollaborator } from "./collaborators-data";
import { settledOrBlocked, transactionBackendPid } from "./lock-waits.test-helper";

const RUN = `collab-${Date.now().toString(36)}`;
const personIds: string[] = [];
const targetHandles: string[] = [];
let ownerId = "";
let projectId = "";

describe.skipIf(!process.env.DATABASE_URL)("collaborator invite capacity", () => {
  beforeAll(async () => {
    const ownerHandle = `${RUN.replace(/-/g, "")}owner`;
    const people = await db().person.createManyAndReturn({
      data: [
        { email: `${RUN}-owner@example.test`, displayName: "Audit owner", handle: ownerHandle },
        ...Array.from({ length: 11 }, (_, index) => ({
          email: `${RUN}-${index}@example.test`,
          displayName: `Audit target ${index}`,
          handle: `${RUN.replace(/-/g, "")}u${index}`,
        })),
      ],
      select: { id: true, handle: true },
    });
    const owner = people.find((person) => person.handle === ownerHandle);
    if (!owner) throw new Error("The owner fixture was not created.");
    const targets = people.filter((person) => person.handle !== ownerHandle);
    ownerId = owner.id;
    personIds.push(...people.map((person) => person.id));
    targetHandles.push(...targets.map((target) => target.handle!));

    const project = await db().project.create({
      data: { ownerId, title: `Audit collaboration ${RUN}`, track: "Tools", status: "approved" },
      select: { id: true },
    });
    projectId = project.id;
    await db().projectCollaborator.createMany({
      data: targets.slice(0, 3).map((person) => ({ projectId, personId: person.id, invitedById: ownerId, status: "accepted" })),
    });
  });

  afterAll(async () => {
    if (personIds.length) await db().notification.deleteMany({ where: { personId: { in: personIds } } });
    if (projectId) {
      await db().projectCollaborator.deleteMany({ where: { projectId } });
      await db().project.deleteMany({ where: { id: projectId } });
    }
    if (personIds.length) await db().person.deleteMany({ where: { id: { in: personIds } } });
  });

  test("a target banned before the invite commits cannot receive an invitation", async () => {
    const handle = targetHandles[3]!;
    const target = await db().person.findUniqueOrThrow({ where: { handle }, select: { id: true } });
    let pending: ReturnType<typeof inviteCollaborator> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.person.update({ where: { id: target.id }, data: { bannedAt: new Date() } });
      pending = inviteCollaborator(ownerId, projectId, handle);
      await settledOrBlocked(pending, 1, blockerPid);
    });
    expect(await pending).toMatchObject({ ok: false, message: "That builder cannot be invited to this project." });
    expect(await db().projectCollaborator.count({ where: { projectId, personId: target.id } })).toBe(0);
    await db().person.update({ where: { id: target.id }, data: { bannedAt: null } });
  });

  test("an invitation that waits behind completed erasure leaves no collaborator row", async () => {
    const handle = targetHandles[4]!;
    const target = await db().person.findUniqueOrThrow({ where: { handle }, select: { id: true, email: true, handle: true } });
    let pending: ReturnType<typeof inviteCollaborator> | undefined;
    try {
      await db().$transaction(async (tx) => {
        const blockerPid = await transactionBackendPid(tx);
        const now = new Date();
        await tx.person.update({
          where: { id: target.id },
          data: { email: `erased-${target.id}@invalid.invalid`, displayName: "Deleted account", handle: null },
        });
        await tx.erasureRequest.create({
          data: { personId: target.id, status: "done", scheduledFor: now, completedAt: now },
        });
        pending = inviteCollaborator(ownerId, projectId, handle);
        await settledOrBlocked(pending, 1, blockerPid);
      });
      expect(await pending).toMatchObject({ ok: false, message: "That builder cannot be invited to this project." });
      expect(await db().projectCollaborator.count({ where: { projectId, personId: target.id } })).toBe(0);
    } finally {
      await db().projectCollaborator.deleteMany({ where: { projectId, personId: target.id } });
      await db().erasureRequest.deleteMany({ where: { personId: target.id } });
      await db().person.update({ where: { id: target.id }, data: { email: target.email, handle: target.handle } });
    }
  });

  test("concurrent invitations do not exceed the four-builder limit", async () => {
    const results = await Promise.all(targetHandles.slice(3).map((handle) => inviteCollaborator(ownerId, projectId, handle)));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await db().projectCollaborator.count({ where: { projectId, status: { in: ["invited", "accepted"] } } })).toBe(4);
  });
});
