// The owner's picker on the project page: what it may add and remove, and when it may not.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "../db";
import { projectCodingTime, setProjectHackatime } from "./data";
import { HACKATIME_CONSENT_VERSION } from "./oauth";

const RUN = `picker-${Date.now().toString(36)}`;
let previousFlag: string | undefined;
let personId = "";

const project = (data: { status?: string; approvedMinutes?: number } = {}) =>
  db().project.create({ data: { ownerId: personId, title: "Rover", track: "Tools", ...data }, select: { id: true } });
const names = async (projectId: string) => (await projectCodingTime(personId, projectId)).projects.filter((row) => row.here).map((row) => row.name).sort();

describe.skipIf(!process.env.DATABASE_URL)("choosing a project's Hackatime projects", () => {
  beforeAll(async () => {
    previousFlag = process.env.HACKATIME_LINK_ENABLED;
    process.env.HACKATIME_LINK_ENABLED = "on";
    personId = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Picker" }, select: { id: true } })).id;
    await db().hackatimeLink.create({ data: { personId, hackatimeUserId: RUN, accessTokenEncrypted: "stored", consentedAt: new Date(), consentVersion: HACKATIME_CONSENT_VERSION } });
    for (const name of ["app", "firmware"]) await db().hackatimeProject.create({ data: { personId, name, totalSeconds: 5400 } });
  });

  afterAll(async () => {
    if (personId) {
      await db().auditEvent.deleteMany({ where: { actorId: personId } });
      await db().person.deleteMany({ where: { id: personId } });
    }
    if (previousFlag === undefined) delete process.env.HACKATIME_LINK_ENABLED;
    else process.env.HACKATIME_LINK_ENABLED = previousFlag;
  });

  test("adds and removes on an open project and totals the time", async () => {
    const { id } = await project();
    expect(await setProjectHackatime(personId, id, ["app", "firmware"])).toEqual({ ok: true, added: 2, removed: 0 });
    expect((await projectCodingTime(personId, id)).totalHours).toBe(3);
    expect(await setProjectHackatime(personId, id, ["firmware"])).toEqual({ ok: true, added: 0, removed: 1 });
    expect(await names(id)).toEqual(["firmware"]);
    expect(await setProjectHackatime(personId, id, [])).toEqual({ ok: true, added: 0, removed: 1 });
  });

  test("changes nothing on a submitted project, and removes nothing once hours were approved", async () => {
    const submitted = await project({ status: "submitted" });
    expect(await setProjectHackatime(personId, submitted.id, ["app"])).toEqual({ ok: false, code: "locked" });
    const reopened = await project();
    await setProjectHackatime(personId, reopened.id, ["app"]);
    await db().project.update({ where: { id: reopened.id }, data: { approvedMinutes: 60 } });
    expect(await setProjectHackatime(personId, reopened.id, [])).toEqual({ ok: false, code: "locked" });
    expect(await names(reopened.id)).toEqual(["app"]);
  });

  test("refuses someone else's project", async () => {
    expect(await setProjectHackatime("nobody", (await project()).id, ["app"])).toEqual({ ok: false, code: "not-found" });
  });
});
