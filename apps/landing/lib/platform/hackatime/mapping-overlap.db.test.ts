// Mapping two Hackatime projects to one LOADOUT project counts an overlapping day once straight away, not only after the next sync.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "../db";
import { mapProjectNamesInTransaction } from "./data";
import { totalSeconds } from "./hours";
import { HACKATIME_CONSENT_VERSION } from "./oauth";

const RUN = `overlap-${Date.now().toString(36)}`;
const HOUR = 3600;
let previousFlag: string | undefined;
let personId = "";

const day = (date: string, hackatimeName: string, seconds: number) =>
  db().hoursDay.create({ data: { personId, hackatimeName, day: new Date(`${date}T00:00:00Z`), seconds } });

describe.skipIf(!process.env.DATABASE_URL)("mapping Hackatime projects", () => {
  beforeAll(async () => {
    previousFlag = process.env.HACKATIME_LINK_ENABLED;
    process.env.HACKATIME_LINK_ENABLED = "on";
    personId = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Overlap" }, select: { id: true } })).id;
    await db().hackatimeLink.create({ data: { personId, hackatimeUserId: RUN, accessTokenEncrypted: "stored", consentedAt: new Date(), consentVersion: HACKATIME_CONSENT_VERSION } });
    for (const name of ["app", "firmware", "other"]) await db().hackatimeProject.create({ data: { personId, name } });
    await day("2026-12-07", "app", HOUR);
    await day("2026-12-07", "firmware", 2 * HOUR);
    await day("2026-12-07", "other", HOUR);
    await day("2026-12-08", "app", HOUR);
  });

  afterAll(async () => {
    if (personId) {
      await db().auditEvent.deleteMany({ where: { actorId: personId } });
      await db().person.deleteMany({ where: { id: personId } });
    }
    if (previousFlag === undefined) delete process.env.HACKATIME_LINK_ENABLED;
    else process.env.HACKATIME_LINK_ENABLED = previousFlag;
  });

  test("keeps only the largest of a day's hours across the projects mapped together", async () => {
    const project = await db().project.create({ data: { ownerId: personId, title: "Rover", track: "Tools" }, select: { id: true } });
    expect(await db().$transaction((tx) => mapProjectNamesInTransaction(tx, personId, ["app", "firmware"], project.id))).toEqual({ ok: true, mapped: 2 });
    // 7 December: firmware's 2 h stands for both, and the unmapped hour stays. 8 December: the single hour stays.
    expect(await totalSeconds(personId)).toBe(4 * HOUR);
    const kept = await db().hoursDay.findMany({ where: { personId }, orderBy: [{ day: "asc" }, { hackatimeName: "asc" }], select: { hackatimeName: true } });
    expect(kept.map((row) => row.hackatimeName)).toEqual(["firmware", "other", "app"]);
  });
});
