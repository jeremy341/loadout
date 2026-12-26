// The public builder counts against a real database. Skipped without DATABASE_URL.
import { afterAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { createSponsorGuest } from "./sponsor-account";
import { computeSnapshots } from "./stats-data";

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const made: string[] = [];

type Counts = { totalBuilders: number; activeBuilders: number; toolsBuilders: number };

async function counts(): Promise<Counts> {
  const { rows } = await computeSnapshots(new Date());
  const overview = rows.find((row) => row.kind === "overview")?.data as { totalBuilders: number; activeBuilders: number };
  const tracks = rows.find((row) => row.kind === "tracks")?.data as { track: string; builders: number }[];
  return {
    totalBuilders: overview.totalBuilders,
    activeBuilders: overview.activeBuilders,
    toolsBuilders: tracks.find((row) => row.track === "Tools")?.builders ?? 0,
  };
}

// A person with a handle who has a project on the Tools track, a journal entry on it and hours today.
async function work(personId: string, handle: string): Promise<void> {
  await db().person.update({ where: { id: personId }, data: { handle } });
  const project = await db().project.create({ data: { ownerId: personId, title: handle, track: "Tools" } });
  await db().journalEntry.create({ data: { projectId: project.id, authorId: personId, title: "Week 1", body: "Wrote the parser.", hours: 1 } });
  await db().hackatimeProject.create({ data: { personId, name: handle, projectId: project.id, totalSeconds: 3600 } });
  const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
  await db().hoursDay.create({ data: { personId, hackatimeName: handle, day: today, seconds: 3600 } });
}

describe.skipIf(!process.env.DATABASE_URL)("public builder counts", () => {
  afterAll(async () => {
    await db().person.deleteMany({ where: { id: { in: made } } });
  });

  test("count a builder and leave out a sponsor guest", async () => {
    const before = await counts();

    const guest = await createSponsorGuest();
    made.push(guest);
    await work(guest, `guest-${RUN}`);
    expect(await counts()).toEqual(before);

    const { id } = await db().person.create({ data: { email: `stats-${RUN}@test.invalid`, displayName: "Builder" }, select: { id: true } });
    made.push(id);
    await work(id, `builder-${RUN}`);
    expect(await counts()).toEqual({
      totalBuilders: before.totalBuilders + 1,
      activeBuilders: before.activeBuilders + 1,
      toolsBuilders: before.toolsBuilders + 1,
    });
  });
});
