// The leaderboard leaves out a builder with a block either way with the viewer, read on every request like the stats setting.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { leaderboard } from "./community-data";

const RUN = `lboard${Date.now().toString(36)}`;
// A day after any real snapshot, so this one is the latest the board reads.
const DAY = new Date("2999-01-01T00:00:00.000Z");
const KIND = "leaderboard-all";
const personIds: string[] = [];
const handles: Record<string, string> = {};

async function builder(suffix: string) {
  const person = await db().person.create({
    data: { email: `${RUN}-${suffix}@example.test`, displayName: `Audit ${suffix}`, handle: `${RUN}${suffix}`, statsVisible: true },
    select: { id: true },
  });
  personIds.push(person.id);
  handles[suffix] = `${RUN}${suffix}`;
  return person.id;
}

describe.skipIf(!process.env.DATABASE_URL)("leaderboard and blocks", () => {
  let viewer = "";
  let blocker = "";
  let blocked = "";
  let other = "";

  beforeAll(async () => {
    viewer = await builder("viewer");
    blocker = await builder("blocker");
    blocked = await builder("blocked");
    other = await builder("other");
    await db().block.createMany({ data: [{ blockerId: blocker, blockedId: viewer }, { blockerId: viewer, blockedId: blocked }] });
    const rows = [blocker, blocked, other, viewer].map((personId, index) => ({ personId, hours: 40 - index }));
    await db().statSnapshot.create({ data: { day: DAY, kind: KIND, data: { rows } } });
  });

  afterAll(async () => {
    await db().statSnapshot.deleteMany({ where: { day: DAY, kind: KIND } });
    if (personIds.length) await db().person.deleteMany({ where: { id: { in: personIds } } });
  });

  test("a viewer does not see builders blocked either way", async () => {
    const seen = (await leaderboard("all", viewer)).rows.map((row) => row.handle);
    expect(seen).toEqual([handles.other, handles.viewer]);
  });

  test("without a viewer everyone with stats on is listed", async () => {
    const seen = (await leaderboard("all")).rows.map((row) => row.handle);
    expect(seen).toEqual([handles.blocker, handles.blocked, handles.other, handles.viewer]);
  });
});
