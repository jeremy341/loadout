import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { inviteCollaborator } from "./collaborators-data";

const RUN = `collab-${Date.now().toString(36)}`;
const personIds: string[] = [];
const targetHandles: string[] = [];
let ownerId = "";
let projectId = "";

describe.skipIf(!process.env.DATABASE_URL)("collaborator invite capacity", () => {
  beforeAll(async () => {
    const owner = await db().person.create({
      data: { email: `${RUN}-owner@example.test`, displayName: "Audit owner", handle: `${RUN.replace(/-/g, "")}owner` },
      select: { id: true },
    });
    ownerId = owner.id;
    personIds.push(owner.id);

    const targets = await Promise.all(Array.from({ length: 11 }, (_, index) => db().person.create({
      data: {
        email: `${RUN}-${index}@example.test`,
        displayName: `Audit target ${index}`,
        handle: `${RUN.replace(/-/g, "")}u${index}`,
      },
      select: { id: true, handle: true },
    })));
    personIds.push(...targets.map((target) => target.id));
    targetHandles.push(...targets.map((target) => target.handle!));

    const project = await db().project.create({
      data: { ownerId, title: `Audit collaboration ${RUN}`, track: "Tools", status: "approved" },
      select: { id: true },
    });
    projectId = project.id;
    await db().projectCollaborator.createMany({
      data: targets.slice(0, 3).map((target) => ({ projectId, personId: target.id, invitedById: ownerId, status: "accepted" })),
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

  test("concurrent invitations do not exceed the four-builder limit", async () => {
    const results = await Promise.all(targetHandles.slice(3).map((handle) => inviteCollaborator(ownerId, projectId, handle)));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await db().projectCollaborator.count({ where: { projectId, status: { in: ["invited", "accepted"] } } })).toBe(4);
  });
});
