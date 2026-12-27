// The Reviews and Hours queries against a real database. Rows are dated in 2044 so no other test's rows fall in the window.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `reviewstats-${Date.now().toString(36)}`;
const NOW = new Date("2044-06-15T12:00:00.000Z");

const { db } = await import("./db");
const { loadHourStats, loadReviewStats, OTHER_TRACKS } = await import("./program-review-stats");

describe.skipIf(!HAS_DB)("review and hour stats against the database", () => {
  const ids: string[] = [];
  const projects: string[] = [];
  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { targetId: { in: projects } } });
    await db().project.deleteMany({ where: { ownerId: { in: ids } } });
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  test("counts verdicts, waits and hours, names reviewers and no builder", async () => {
    const person = async (name: string) => {
      const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: `${RUN}-${name}` }, select: { id: true } });
      ids.push(row.id);
      return row.id;
    };
    const reviewer = await person("Rev");
    const ship = async (name: string, track: string, data: object) => {
      const ownerId = await person(name);
      const row = await db().project.create({ data: { ownerId, title: name, track, submittedAt: new Date("2044-06-12T00:00:00Z"), ...data }, select: { id: true } });
      projects.push(row.id);
      return row.id;
    };
    const verdict = (projectId: string, after: object, createdAt = "2044-06-14T00:00:00Z") =>
      db().auditEvent.create({ data: { actorId: reviewer, action: "review.verdict", targetType: "project", targetId: projectId, reason: "ok", after, createdAt: new Date(createdAt) } });
    const approve = async (name: string, track: string) => {
      const id = await ship(name, track, { status: "approved", approvedMinutes: 360, aiEstimatedPercent: 10 });
      await verdict(id, { verdict: "approved", newMinutes: 360, claimedMinutes: 480, approvedMinutes: 360, aiMinutes: 120 });
      const { ownerId } = await db().project.findUniqueOrThrow({ where: { id }, select: { ownerId: true } });
      await db().journalEntry.createMany({
        data: [
          { projectId: id, authorId: ownerId, title: "Hackatime", body: "", hours: 4, status: "approved", tracked: true },
          { projectId: id, authorId: ownerId, title: "J", body: "", hours: 4, status: "approved", reviewAction: "partial", keptMinutes: 120 },
        ],
      });
      return id;
    };

    await approve("A", "Tools");
    await approve("B", "Tools");
    // Two builders: nothing drawn from their hours.
    const small = await loadHourStats(7, NOW);
    expect(small).toMatchObject({ hidden: true, ships: 2, hours: null, medianHours: null, cutPercent: null, claim: null, source: null, tracks: [], perShip: [], declaredAi: [] });

    await approve("C", "Tools");
    await approve("D", "Systems");
    const back = await ship("E", "Compute", { status: "needs-changes", resubmitCount: 1 });
    await verdict(back, { verdict: "needs_changes", reasonCode: "readme" }, "2044-06-13T00:00:00Z");
    await ship("F", "Compute", { status: "submitted" });

    const hours = await loadHourStats(7, NOW);
    expect(hours).toMatchObject({ hidden: false, ships: 4, hours: 24, medianHours: 6, cutPercent: 25, aiPercent: 25 });
    expect(hours.claim).toEqual({ claimed: 32, cut: 8 });
    expect(hours.source).toEqual({ hackatime: 16, journal: 8 });
    expect(hours.cutKinds).toEqual([{ label: "Entries trimmed", count: 8 }]);
    // Systems has one builder, so it is merged and takes Tools with it.
    expect(hours.tracks.map((row) => [row.name, row.hours])).toEqual([[OTHER_TRACKS, 24]]);
    expect(hours.overTime.reduce((a, b) => a + b, 0)).toBe(24);

    const reviews = await loadReviewStats(7, NOW);
    expect(reviews.totals).toEqual({ approved: 4, needsChanges: 1, banned: 0, decided: 5, rate: 80 });
    expect(reviews.changes.decided).toBeNull();
    expect(reviews.waits).toMatchObject({ firstHours: 48, finalHours: 48 });
    expect(reviews.resubmits.map((row) => row.count)).toEqual([5, 1, 0, 0]);
    expect(reviews.reasons).toEqual([{ label: "README", count: 1 }]);
    expect(reviews.backlog.total).toBeGreaterThanOrEqual(1);
    expect(reviews.reviewers).toEqual([{ id: reviewer, name: `${RUN}-Rev`, total: 5, counts: [0, 0, 0, 0, 1, 4, 0] }]);
    for (const out of [JSON.stringify(reviews), JSON.stringify(hours)]) {
      expect(out).not.toContain("example.test");
      expect(out).not.toContain(`${RUN}-A`);
    }
  });
});
