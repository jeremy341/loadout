// The stall query against a real database. Waits are dated in 1995 and read as of then, so no other test's rows have waited.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `stallstats-${Date.now().toString(36)}`;
const NOW = new Date("1995-06-30T12:00:00.000Z");
const LONG_AGO = new Date("1995-06-01T12:00:00.000Z");
const JUST_NOW = new Date("1995-06-28T12:00:00.000Z");

const { db } = await import("./db");
const { loadStallStats } = await import("./program-stall-stats");

describe.skipIf(!HAS_DB)("where projects stall, against the database", () => {
  const ids: string[] = [];
  beforeAll(async () => {
    for (let i = 0; i < 4; i++) {
      const person = await db().person.create({ data: { email: `${RUN}-${i}@example.test`, displayName: `${RUN}-name-${i}` }, select: { id: true } });
      ids.push(person.id);
      // The fourth builder's work is all recent, so it is not stalled.
      const at = i === 3 ? JUST_NOW : LONG_AGO;
      const make = (data: object) => db().project.create({ data: { ownerId: person.id, title: "T", track: "Compute", ...data }, select: { id: true } });
      // Unshipped with Hackatime time only: no journal.
      const tracked = await make({});
      await db().hackatimeProject.create({ data: { personId: person.id, name: "repo", projectId: tracked.id } });
      await db().hoursDay.create({ data: { personId: person.id, hackatimeName: "repo", day: at, seconds: 3600 } });
      // Unshipped with a journal entry.
      const written = await make({});
      await db().journalEntry.create({ data: { projectId: written.id, authorId: person.id, title: "T", body: "B", hours: 1, createdAt: at } });
      // Never started: no time and no entry.
      await make({});
      await make({ status: "needs-changes", statusChangedAt: at, submittedAt: at, firstShippedAt: at });
      await make({ status: "approved", approvedMinutes: 600, statusChangedAt: at, submittedAt: at, firstShippedAt: at });
    }
    // A cancelled order is not an order; a standing one takes the first builder out of the last step.
    await db().shopOrder.create({ data: { number: `${RUN}-a`, personId: ids[0]!, totalOre: 1, status: "placed" } });
    await db().shopOrder.create({ data: { number: `${RUN}-b`, personId: ids[1]!, totalOre: 1, status: "cancelled" } });
  });
  afterAll(async () => {
    await db().customOrder.deleteMany({ where: { personId: { in: ids } } });
    await db().shopOrder.deleteMany({ where: { personId: { in: ids } } });
    await db().project.deleteMany({ where: { ownerId: { in: ids } } });
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  test("counts each step without naming anyone", async () => {
    const stats = await loadStallStats(NOW);
    expect(stats.unshipped).toEqual({ count: 6, medianDays: 29, tracks: [{ track: "Compute", count: 6, medianDays: 29 }] });
    expect(stats.changes).toEqual({ count: 3, medianDays: 29, tracks: [{ track: "Compute", count: 3, medianDays: 29 }] });
    // Two builders are left, which is too few to show.
    expect(stats.noOrder).toEqual({ count: null, medianDays: null, tracks: [] });
    const text = JSON.stringify(stats);
    for (const secret of [RUN, ...ids]) expect(text).not.toContain(secret);
  });

  test("a builder whose only order is an accepted Custom Order is not counted as having none", async () => {
    for (const personId of [ids[1]!, ids[2]!]) await db().customOrder.create({ data: { personId, status: "accepted" } });
    expect((await loadStallStats(NOW)).noOrder).toEqual({ count: 0, medianDays: null, tracks: [] });
  });
});
