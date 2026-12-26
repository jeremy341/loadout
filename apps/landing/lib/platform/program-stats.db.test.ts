// The Program stats queries against a real database. Rows are dated in 2040 so no other test's rows fall in the window.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `progstats-${Date.now().toString(36)}`;
const NOW = new Date("2040-06-15T12:00:00.000Z");

const { db } = await import("./db");
const { loadProgramStats } = await import("./program-stats");

describe.skipIf(!HAS_DB)("program stats against the database", () => {
  const ids: string[] = [];
  afterAll(async () => {
    await db().reviewPayout.deleteMany({ where: { reviewerId: { in: ids } } });
    await db().project.deleteMany({ where: { ownerId: { in: ids } } });
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  test("counts signups, ships, turnaround and verdicts, with display names only", async () => {
    const person = async (name: string, createdAt: string) => {
      const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: name, createdAt: new Date(createdAt) }, select: { id: true } });
      ids.push(row.id);
      return row.id;
    };
    const shipper = await person("Shipper", "2040-06-14T10:00:00Z");
    await person("Idle", "2040-06-14T11:00:00Z");
    const reviewer = await person("Rev", "2039-01-01T00:00:00Z");
    await db().project.create({ data: { ownerId: shipper, title: "A", track: "Tools", submittedAt: new Date("2040-06-14T12:00:00Z"), firstShippedAt: new Date("2040-06-14T12:00:00Z"), firstPassAt: new Date("2040-06-14T18:00:00Z") } });
    await db().reviewPayout.createMany({
      data: [
        { reviewerId: reviewer, kind: "first_pass", amountOre: 5, createdAt: new Date("2040-06-14T18:00:00Z") },
        { reviewerId: reviewer, kind: "first_pass", amountOre: 7, status: "cancelled", createdAt: new Date("2040-06-14T18:00:00Z") },
      ],
    });

    // Nothing in the window before yet, so nothing to compare with.
    expect((await loadProgramStats(7, NOW)).changes).toEqual({ signups: null, ships: null, medianHours: null, averageHours: null });
    const early = await person("Early", "2040-06-05T10:00:00Z");
    await db().project.create({ data: { ownerId: early, title: "B", submittedAt: new Date("2040-06-05T12:00:00Z"), firstPassAt: new Date("2040-06-05T22:00:00Z") } });

    const stats = await loadProgramStats(7, NOW);
    expect(stats.signups).toHaveLength(7);
    expect(stats.signups.at(-2)).toEqual({ day: "2040-06-14", count: 2 });
    expect(stats.cohorts[0]).toMatchObject({ joined: 2, shipped: 1 });
    // One builder on a track is not enough to name it.
    expect(stats.ships.at(-2)).toEqual({ day: "2040-06-14", count: 1, tracks: [{ track: "Other", count: 1 }] });
    expect(stats.tracks).toEqual([{ track: "Other", count: 1, change: null }]);
    expect([stats.signupsBefore.length, stats.signupsBefore.reduce((a, b) => a + b, 0), stats.shipsBefore.reduce((a, b) => a + b, 0)]).toEqual([7, 1, 1]);
    expect(stats.totals).toEqual({ signups: 2, ships: 1 });
    expect(stats.changes).toEqual({ signups: 1, ships: 0, medianHours: -4, averageHours: -4 });
    expect(stats.turnaround).toEqual({ ships: 1, medianHours: 6, averageHours: 6 });
    expect(stats.reviewers).toEqual([{ id: reviewer, name: "Rev", verdicts: 1, payOre: 5, change: null }]);
    expect(JSON.stringify(stats)).not.toContain("example.test");

    // A range that ended earlier leaves out everything after it.
    const past = await loadProgramStats(7, new Date("2040-06-07T23:59:59.999Z"));
    expect(past.totals).toEqual({ signups: 1, ships: 1 });
    expect(past.cohorts[0]).toMatchObject({ joined: 1 });
    expect(past.reviewers).toEqual([]);
  });
});
