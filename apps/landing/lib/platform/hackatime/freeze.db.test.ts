// The frozen copy of a ship's Hackatime days, against the real database. Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";
import { db } from "../db";
import { freezeShipHours, shipHourRows } from "./freeze";

const RUN = `freeze-${Date.now().toString(36)}`;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe.skipIf(!process.env.DATABASE_URL)("frozen ship hours", () => {
  let personId = "";
  afterAll(async () => {
    if (!personId) return;
    await db().project.deleteMany({ where: { ownerId: personId } });
    await db().person.delete({ where: { id: personId } });
  });

  test("time coded after the submit does not change a locked ship, and an open ship reads live", async () => {
    personId = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: RUN } })).id;
    const at = new Date("2026-12-05T18:00:00Z");
    const project = await db().project.create({ data: { ownerId: personId, title: RUN, description: RUN, status: "submitted", submittedAt: at } });
    await db().hackatimeProject.create({ data: { personId, name: "app", projectId: project.id } });
    await db().hoursDay.create({ data: { personId, hackatimeName: "app", day: day("2026-12-05"), seconds: 70 * 3600 } });
    await db().$transaction((tx) => freezeShipHours(tx, project.id, [personId], at));

    await db().hoursDay.updateMany({ where: { personId }, data: { seconds: 80 * 3600 } });
    const live = await db().hoursDay.findMany({ where: { personId }, select: { personId: true, hackatimeName: true, day: true, seconds: true } });
    const mapped = [{ personId, name: "app", projectId: project.id }];
    const ship = await db().project.findUniqueOrThrow({ where: { id: project.id }, select: { id: true, status: true, submittedAt: true, hoursFrozenAt: true } });

    expect((await shipHourRows(ship, live, mapped)).map((row) => row.seconds)).toEqual([70 * 3600]);
    expect((await shipHourRows({ ...ship, status: "needs-changes" }, live, mapped)).map((row) => row.seconds)).toEqual([80 * 3600]);
  });
});
