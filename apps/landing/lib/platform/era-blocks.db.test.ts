// The Community feed of latest Era contributions and blocks, against the real database. Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";
import { eraContributions } from "./community-data";
import { db } from "./db";
import { readCurrentEraPoints } from "./era-points-data";

const RUN = `era-blocks-${Date.now().toString(36)}`;
const ERA = { LOADOUT_ERA_NAME: "Build Window", LOADOUT_ERA_STARTED_AT: "2026-01-01", LOADOUT_ERA_TARGET_POINTS: "1000" };
const people: string[] = [];

async function person(name: string): Promise<string> {
  const id = (await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: name, handle: `${RUN}-${name}` }, select: { id: true } })).id;
  people.push(id);
  return id;
}

describe.skipIf(!process.env.DATABASE_URL)("blocks and the latest Era contributions", () => {
  afterAll(async () => {
    await db().block.deleteMany({ where: { OR: [{ blockerId: { in: people } }, { blockedId: { in: people } }] } });
    await db().project.deleteMany({ where: { ownerId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("a builder blocked either way is left out of the feed, and the Era total still counts their work", async () => {
    const viewer = await person("viewer");
    const blockedByViewer = await person("blocked");
    const blocker = await person("blocker");
    const friend = await person("friend");
    // Newest first, and later than anything another test leaves behind.
    const owners = [blockedByViewer, blocker, friend];
    for (const [index, ownerId] of owners.entries()) {
      await db().project.create({ data: { ownerId, title: `Era ${index} ${RUN}`, track: "Tools", status: "approved", approvedMinutes: 120, statusChangedAt: new Date(Date.UTC(2099, 0, 3 - index)) } });
    }
    const handles = (latest: { handle: string | null }[]) => latest.map((row) => row.handle).filter((handle) => handle?.startsWith(RUN));
    const everyone = ["blocked", "blocker", "friend"].map((name) => `${RUN}-${name}`);
    const before = await readCurrentEraPoints(viewer, ERA);
    expect(handles(before!.latest)).toEqual(everyone);
    expect(handles((await eraContributions(viewer)).latest)).toEqual(everyone);

    await db().block.createMany({ data: [{ blockerId: viewer, blockedId: blockedByViewer }, { blockerId: blocker, blockedId: viewer }] });

    const after = await readCurrentEraPoints(viewer, ERA);
    expect(handles(after!.latest)).toEqual([`${RUN}-friend`]);
    expect(after!.calculation.totalPoints).toBe(before!.calculation.totalPoints);
    expect(handles((await eraContributions(viewer)).latest)).toEqual([`${RUN}-friend`]);
    // Someone with no block sees everyone, and so does a read with no viewer.
    expect(handles((await eraContributions(friend)).latest)).toEqual(everyone);
    expect(handles((await readCurrentEraPoints(null, ERA))!.latest)).toEqual(everyone);
  });
});
