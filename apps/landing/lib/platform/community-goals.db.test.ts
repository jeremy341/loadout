// Goal counting and reward levels against a real database. Rows are dated in 2041 so no other test's rows fall in the window.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `goals-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { goalCurrent, goalWindow, checkGoalLevel } = await import("./community-goals");
const { listGoals } = await import("./community-data");
const { createDbCommunityGoal, updateDbCommunityGoal, saveDbGoalLevel, deleteDbGoalLevel } = await import("./content-data");

test("a level stays between 1 and the target and needs a reward", () => {
  expect(checkGoalLevel({ threshold: 10, reward: "x" }, 10).ok).toBe(true);
  for (const bad of [{ threshold: 0, reward: "x" }, { threshold: 11, reward: "x" }, { threshold: 1.5, reward: "x" }, { threshold: 1, reward: " " }]) {
    expect(checkGoalLevel(bad, 10).ok).toBe(false);
  }
});

test("the window takes in the whole of the last day", () => {
  const day = (d: string) => new Date(`${d}T00:00:00Z`);
  expect(goalWindow({ startsAt: null, createdAt: day("2041-01-01"), endsAt: day("2041-01-31"), closedAt: null })).toEqual({ gte: day("2041-01-01"), lt: day("2041-02-01") });
});

describe.skipIf(!HAS_DB)("community goals against the database", () => {
  const people: string[] = [];
  const goals: string[] = [];
  const audits: string[] = [];
  afterAll(async () => {
    await db().auditEvent.deleteMany({ where: { OR: [{ targetId: { in: [...goals, ...audits] } }, { actorId: RUN }] } });
    await db().communityGoal.deleteMany({ where: { id: { in: goals } } });
    await db().project.deleteMany({ where: { ownerId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  const window = { startsAt: new Date("2041-03-01T00:00:00Z"), endsAt: new Date("2041-03-31T00:00:00Z"), closedAt: null, createdAt: new Date("2041-01-01T00:00:00Z"), current: 7 };

  test("counts ships and approved hours by window and track, leaving banned work out", async () => {
    const person = async (name: string, bannedAt: Date | null = null) => {
      const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: name, bannedAt }, select: { id: true } });
      people.push(row.id);
      return row.id;
    };
    const good = await person("Good");
    const banned = await person("Banned", new Date());
    const project = async (ownerId: string, track: string, shipped: string, approvedMinutes: number, newMinutes: number) => {
      const at = new Date(`${shipped}T12:00:00Z`);
      const row = await db().project.create({ data: { ownerId, title: track, track, firstShippedAt: at, approvedMinutes, status: "approved" }, select: { id: true } });
      audits.push(row.id);
      await db().auditEvent.create({ data: { actorId: RUN, action: "review.verdict", targetType: "project", targetId: row.id, reason: "t", after: { verdict: "approved", newMinutes }, createdAt: at } });
    };
    await project(good, "Tools", "2041-03-31", 600, 600);
    await project(good, "Systems", "2041-03-02", 60, 180); // corrected down to one hour since
    await project(good, "Tools", "2041-04-01", 600, 600); // after the window
    await project(banned, "Tools", "2041-03-02", 600, 600);

    expect(await goalCurrent({ ...window, metric: "manual", track: null })).toBe(7);
    expect(await goalCurrent({ ...window, metric: "ships", track: null })).toBe(2);
    expect(await goalCurrent({ ...window, metric: "ships", track: "Tools" })).toBe(1);
    expect(await goalCurrent({ ...window, metric: "approved_hours", track: null })).toBe(11);
    expect(await goalCurrent({ ...window, metric: "approved_hours", track: "Systems" })).toBe(1);
  });

  test("adds, edits and removes levels with an audit trail", async () => {
    const draft = { key: RUN, title: "T", body: "B", current: 5, target: 10, endsAt: null, closedAt: null };
    const { id } = await createDbCommunityGoal(draft, RUN);
    goals.push(id);
    const read = async () => (await listGoals()).find((goal) => goal.id === id)!;
    expect((await read()).levels).toEqual([]);

    await saveDbGoalLevel(id, { threshold: 8, reward: " Stickers " }, RUN);
    await expect(saveDbGoalLevel(id, { threshold: 8, reward: "Again" }, RUN)).rejects.toThrow("already has a level");
    await expect(saveDbGoalLevel(id, { threshold: 11, reward: "Over" }, RUN)).rejects.toThrow("from 1 to the target");
    await expect(updateDbCommunityGoal(id, { ...draft, target: 7 }, RUN)).rejects.toThrow("above that target");

    const [level] = (await read()).levels;
    expect(level).toMatchObject({ threshold: 8, reward: "Stickers" });
    await saveDbGoalLevel(id, { levelId: level!.id, threshold: 4, reward: "Pins" }, RUN);
    expect((await read()).levels).toMatchObject([{ threshold: 4, reward: "Pins" }]);

    // A counted goal keeps the stored manual figure.
    await updateDbCommunityGoal(id, { ...draft, current: 9, metric: "ships", track: "Compute", startsAt: new Date("2041-09-01T00:00:00Z") }, RUN);
    expect(await read()).toMatchObject({ current: 0, metric: "ships", track: "Compute" });
    expect((await db().communityGoal.findUnique({ where: { id } }))!.current).toBe(5);

    await deleteDbGoalLevel(level!.id, RUN);
    expect((await read()).levels).toEqual([]);
    const actions = (await db().auditEvent.findMany({ where: { targetId: id }, select: { action: true } })).map((row) => row.action).sort();
    expect(actions).toEqual(["community_goal.create", "community_goal.level_add", "community_goal.level_remove", "community_goal.level_update", "community_goal.update"]);
  });
});
