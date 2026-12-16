// Approved progress against the real database. The shop (discounts and requisitions at checkout), Custom Orders (eligibility and
// requisition hours) and track progress (levels, Track XP, the bot and /api/v1/me/tracks) must read one rule: approved time goes
// to whoever did the work (team-credit decision 5), a project keeps counting while its update is a draft or in review, and a banned
// project counts nowhere. Run with DATABASE_URL exported.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `credited-${Date.now().toString(36)}`;

const { db } = await import("./db");
const { getEarnedShopProgress } = await import("./earned-shop-progress");
const { customOrderEligibilityForPerson, customOrderRequisitionsForPerson } = await import("./custom-orders-data");
const { ownTrackProjects } = await import("./api-v1/queries-data");
const { requisitionsEarned } = await import("./requisitions");
const { approvedTrackHoursFromProjects } = await import("./earned-shop-progress");

const people: string[] = [];
const ZERO = { Tools: 0, Systems: 0, Compute: 0, Hardware: 0 };

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

async function project(ownerId: string, data: { track: string; status: string; approvedMinutes: number; isUpdate?: boolean; bannedAt?: Date | null }): Promise<string> {
  const row = await db().project.create({ data: { ownerId, title: `${RUN} ${data.track} ${data.status}`, ...data }, select: { id: true } });
  return row.id;
}

async function approvedEntry(projectId: string, authorId: string, keptMinutes: number): Promise<void> {
  await db().journalEntry.create({ data: { projectId, authorId, title: "Work", body: "Approved work.", hours: keptMinutes / 60, status: "approved", reviewAction: "approve-all", keptMinutes } });
}

// Track hours as the three readers see them, for one person.
async function readers(personId: string) {
  const shop = (await getEarnedShopProgress(personId)).approved;
  const tracks = approvedTrackHoursFromProjects(await ownTrackProjects(personId));
  const custom = await customOrderEligibilityForPerson(personId);
  return { shop, tracks, customRequisitions: await customOrderRequisitionsForPerson(personId), custom };
}

describe.skipIf(!HAS_DB)("approved progress: one rule for the shop, Custom Orders and track progress", () => {
  afterAll(async () => {
    if (HAS_DB) await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("the shop credits a teammate's approved minutes to the teammate, not the owner", async () => {
    const owner = await person("owner");
    const mate = await person("mate");
    const ship = await project(owner, { track: "Tools", status: "approved", approvedMinutes: 30 * 60 });
    await approvedEntry(ship, owner, 6 * 60);
    await approvedEntry(ship, mate, 24 * 60);

    const mine = await readers(mate);
    const theirs = await readers(owner);
    expect(mine.shop).toEqual({ ...ZERO, Tools: 24 });
    expect(theirs.shop).toEqual({ ...ZERO, Tools: 6 });
    // The same numbers every other reader uses.
    expect(mine.tracks).toEqual(mine.shop);
    expect(theirs.tracks).toEqual(theirs.shop);
    expect(mine.customRequisitions).toEqual(requisitionsEarned(mine.shop));
  });

  test("an approved project keeps its hours and its count while its update is a draft or in review", async () => {
    const owner = await person("updater");
    await project(owner, { track: "Hardware", status: "draft", isUpdate: true, approvedMinutes: 30 * 60 });
    await project(owner, { track: "Hardware", status: "in-review", isUpdate: true, approvedMinutes: 10 * 60 });
    // A first ship still in review has nothing approved yet, so it does not count.
    await project(owner, { track: "Hardware", status: "in-review", approvedMinutes: 0 });

    const seen = await readers(owner);
    expect(seen.shop).toEqual({ ...ZERO, Hardware: 40 });
    expect(seen.tracks).toEqual(seen.shop);
    expect(seen.custom.approvedProjectCount).toBe(2);
    expect(seen.customRequisitions).toEqual(requisitionsEarned(seen.shop));
    expect(seen.customRequisitions.Hardware).toBeGreaterThan(0);
    expect(seen.custom.code).not.toBe("approved_project_required");
  });

  test("a banned project's hours count nowhere, for its owner or a teammate", async () => {
    const owner = await person("banned-owner");
    const mate = await person("banned-mate");
    const banned = await project(owner, { track: "Compute", status: "banned", bannedAt: new Date(), approvedMinutes: 20 * 60 });
    await approvedEntry(banned, owner, 10 * 60);
    await approvedEntry(banned, mate, 10 * 60);
    await project(owner, { track: "Systems", status: "approved", approvedMinutes: 3 * 60 });

    for (const who of [owner, mate]) {
      const seen = await readers(who);
      expect(seen.shop.Compute).toBe(0);
      expect(seen.tracks.Compute).toBe(0);
      expect(seen.customRequisitions).toEqual(requisitionsEarned(seen.shop));
    }
    const ownerSeen = await readers(owner);
    expect(ownerSeen.shop).toEqual({ ...ZERO, Systems: 3 });
    expect(ownerSeen.custom.approvedProjectCount).toBe(1);
  });
});
