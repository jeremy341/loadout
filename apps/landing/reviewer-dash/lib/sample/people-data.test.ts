import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { db } from "@/lib/platform/db";
import { createSponsorGuest } from "@/lib/platform/sponsor-account";
import { resolvePersonAccess } from "@/lib/reviewer/access";
import { persistTeamRoleChange, readTeamRoleTarget, undoPersistedTeamRoleChange } from "./people-data";

const testEnv: Record<string, string | undefined> = process.env;

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let personId = "";

async function setRoles(roles: string[]): Promise<void> {
  await db().roleGrant.deleteMany({ where: { personId } });
  if (roles.length > 0) {
    await db().roleGrant.createMany({ data: roles.map((role) => ({ personId, role })) });
  }
}

test("production does not seed staff fixtures unless the sample flag is explicit", async () => {
  const oldNodeEnv = testEnv.NODE_ENV;
  const oldSampleFlag = process.env.LOADOUT_SAMPLE_STAFF;
  const globalStore = globalThis as unknown as Record<string, unknown>;
  const storeKey = "__loadoutReviewerPeopleStore";
  const previousStore = globalStore[storeKey];
  try {
    testEnv.NODE_ENV = "production";
    delete process.env.LOADOUT_SAMPLE_STAFF;
    delete globalStore[storeKey];
    const productionPeople = await import(`./people-data.ts?prod-off=${RUN}`);
    const productionRoles = await import(`./role-grants.ts?prod-off=${RUN}`);
    expect(productionPeople.peopleStore.admins.size).toBe(0);
    expect(productionPeople.peopleStore.helpers.size).toBe(0);
    expect(productionPeople.peopleStore.fulfillers.size).toBe(0);
    expect(productionPeople.peopleStore.log).toEqual([]);
    expect(productionRoles.HANDLE_BY_EMAIL).toEqual({});

    process.env.LOADOUT_SAMPLE_STAFF = "1";
    delete globalStore[storeKey];
    const samplePeople = await import(`./people-data.ts?prod-on=${RUN}`);
    const sampleRoles = await import(`./role-grants.ts?prod-on=${RUN}`);
    expect(samplePeople.peopleStore.admins.size).toBeGreaterThan(0);
    expect(sampleRoles.HANDLE_BY_EMAIL["reviewer@loadout.test"]).toBe("tamsin");
  } finally {
    if (previousStore === undefined) delete globalStore[storeKey];
    else globalStore[storeKey] = previousStore;
    if (oldNodeEnv === undefined) delete testEnv.NODE_ENV;
    else testEnv.NODE_ENV = oldNodeEnv;
    if (oldSampleFlag === undefined) delete process.env.LOADOUT_SAMPLE_STAFF;
    else process.env.LOADOUT_SAMPLE_STAFF = oldSampleFlag;
  }
});

describe.skipIf(!process.env.DATABASE_URL)("persistTeamRoleChange", () => {
  beforeAll(async () => {
    const person = await db().person.create({
      data: {
        email: `team-${RUN}@role-test.example`,
        displayName: "Role test",
      },
    });
    personId = person.id;
  });

  beforeEach(async () => {
    await db().auditEvent.deleteMany({ where: { targetId: personId } });
    await setRoles(["reviewer", "helper"]);
  });

  afterAll(async () => {
    if (!personId) return;
    await db().auditEvent.deleteMany({ where: { targetId: personId } });
    await db().person.deleteMany({ where: { id: personId } });
  });

  test("reads its before-image inside the transaction and audits the committed delta", async () => {
    const result = await persistTeamRoleChange({
      personKey: personId,
      update: (roles: readonly string[]) => roles.filter((role) => role !== "reviewer"),
      actorId: personId,
      reason: "Removed from the review team.",
    });
    expect(result).toMatchObject({ id: personId, before: ["helper", "reviewer"], after: ["helper"] });

    const roles = (await db().roleGrant.findMany({ where: { personId }, select: { role: true } }))
      .map((grant) => grant.role)
      .sort();
    expect(roles).toEqual(["helper"]);

    const event = result?.auditId ? await db().auditEvent.findUnique({ where: { id: result.auditId } }) : null;
    expect(event).toMatchObject({ targetType: "Person", targetId: personId, reason: "Removed from the review team." });
    expect(event?.before).toEqual({ roles: ["helper", "reviewer"] });
    expect(event?.after).toEqual({ roles: ["helper"] });
  });

  test("a change survives clearing the module cache and local store", async () => {
    await setRoles([]);
    await persistTeamRoleChange({
      personKey: personId,
      update: () => ["reviewer", "second_pass"],
      actorId: personId,
      reason: "Granted reviewer permissions.",
    });

    const stores = globalThis as unknown as Record<string, unknown>;
    const storeKey = "__loadoutReviewerPeopleStore";
    const previousStore = stores[storeKey];
    delete stores[storeKey];
    try {
      const restarted = await import(`./people-data.ts?restart=${RUN}`);
      expect(await restarted.readTeamRoleTarget(personId)).toMatchObject({ permissions: ["reviewer", "second_pass"] });
    } finally {
      if (previousStore === undefined) delete stores[storeKey];
      else stores[storeKey] = previousStore;
    }
  });

  test("undo restores the DB before-image once and audits the actual current state", async () => {
    const changed = await persistTeamRoleChange({
      personKey: personId,
      update: (roles: readonly string[]) => roles.filter((role) => role !== "reviewer"),
      actorId: personId,
      reason: "Removed from the review team.",
    });
    expect(changed?.auditId).toBeTruthy();
    const undone = await undoPersistedTeamRoleChange(changed?.auditId ?? "", personId);
    expect(undone).toMatchObject({ before: ["helper"], after: ["helper", "reviewer"] });
    expect(await undoPersistedTeamRoleChange(changed?.auditId ?? "", personId)).toBeNull();

    const grants = (await db().roleGrant.findMany({ where: { personId }, select: { role: true } }))
      .map((grant) => grant.role)
      .sort();
    expect(grants).toEqual(["helper", "reviewer"]);
    const event = undone?.auditId ? await db().auditEvent.findUnique({ where: { id: undone.auditId } }) : null;
    expect(event?.action).toBe("team.role.undo");
    expect(event?.before).toEqual({ roles: ["helper"] });
    expect(event?.after).toEqual({ roles: ["helper", "reviewer"] });
  });

  test("an undo gives no staff role back to a sponsor guest", async () => {
    const id = await createSponsorGuest();
    try {
      await db().roleGrant.create({ data: { personId: id, role: "helper" } });
      const removed = await persistTeamRoleChange({
        personKey: id,
        update: (roles: readonly string[]) => roles.filter((role) => role !== "helper"),
        actorId: personId,
        reason: "A guest account should hold no staff role.",
      });
      expect(removed).toMatchObject({ before: ["helper"], after: [] });
      const refused = await undoPersistedTeamRoleChange(removed?.auditId ?? "", personId).then(() => null, (error: Error) => error.message);
      expect(refused).toContain("sponsor guest");
      expect((await db().roleGrant.findMany({ where: { personId: id }, select: { role: true } })).map((grant) => grant.role)).toEqual(["sponsor"]);
    } finally {
      await db().auditEvent.deleteMany({ where: { targetId: id } });
      await db().person.deleteMany({ where: { id } });
    }
  });

  test("an ID match takes precedence when it collides with another person's handle", async () => {
    const key = `stable-${RUN}`;
    const idTarget = await db().person.create({ data: { id: key, email: `id-${RUN}@role-test.example`, displayName: "ID target" } });
    const handleTarget = await db().person.create({ data: { email: `handle-${RUN}@role-test.example`, displayName: "Handle target", handle: key } });
    try {
      const saved = await persistTeamRoleChange({
        personKey: key,
        update: () => ["reviewer"],
        actorId: personId,
        reason: "Granted reviewer permissions.",
      });
      expect(saved?.id).toBe(idTarget.id);
      expect(await db().roleGrant.count({ where: { personId: idTarget.id, role: "reviewer" } })).toBe(1);
      expect(await db().roleGrant.count({ where: { personId: handleTarget.id, role: "reviewer" } })).toBe(0);
    } finally {
      await db().auditEvent.deleteMany({ where: { targetId: { in: [idTarget.id, handleTarget.id] } } });
      await db().person.deleteMany({ where: { id: { in: [idTarget.id, handleTarget.id] } } });
    }
  });

  test("a second worker reads and denies a revoked grant from the database", async () => {
    await setRoles(["reviewer"]);
    const workerOne = await import(`./people-data.ts?worker-one=${RUN}`);
    const workerTwo = await import(`./people-data.ts?worker-two=${RUN}`);
    await workerOne.persistTeamRoleChange({
      personKey: personId,
      update: (roles: readonly string[]) => roles.filter((role) => role !== "reviewer"),
      actorId: personId,
      reason: "Revoked reviewer permissions.",
    });

    const viewer = await workerTwo.readTeamRoleTarget(personId);
    expect(viewer).toMatchObject({ permissions: [] });
    expect(viewer && resolvePersonAccess({ id: viewer.id, email: viewer.email, roles: [] }, [], [])).toBeNull();
  });

  test("concurrent grant and removal serialize against the current database roles", async () => {
    await setRoles([]);
    const grant = persistTeamRoleChange({
      personKey: personId,
      update: (roles) => [...roles, "reviewer"],
      actorId: personId,
      reason: "Granted reviewer permissions.",
    });
    const remove = persistTeamRoleChange({
      personKey: personId,
      update: (roles: readonly string[]) => roles.filter((role) => role !== "reviewer"),
      actorId: personId,
      reason: "Removed reviewer permissions.",
    });
    const [granted, removed] = await Promise.all([grant, remove]);
    const final = await readTeamRoleTarget(personId);

    expect(granted?.auditId).toBeTruthy();
    if (removed?.auditId) {
      expect(removed.before).toContain("reviewer");
      expect(final?.permissions).not.toContain("reviewer");
    } else {
      expect(final?.permissions).toContain("reviewer");
    }
  });
});
