// Flagships lead the Explore list, newest mark first. Needs a database.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { loadFeedPage } from "./explore-feed-data";

const RUN = `flagfeed${Date.now().toString(36)}`;
let owner = "";
let older = "";
let newer = "";
let plain = "";

const make = async (name: string, createdAt: string, flagshipAt: string | null, repoUrl: string | null) => {
  const project = await db().project.create({
    data: {
      ownerId: owner, title: `${RUN} ${name}`, track: "Tools", status: "approved", repoUrl,
      createdAt: new Date(createdAt), flagshipAt: flagshipAt ? new Date(flagshipAt) : null,
    },
  });
  await db().projectBookmark.create({ data: { personId: owner, projectId: project.id } });
  return project.id;
};

describe.skipIf(!process.env.DATABASE_URL)("Flagships on Explore", () => {
  beforeAll(async () => {
    owner = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: RUN, handle: RUN } })).id;
    // The oldest project carries the newest mark and has no source address: it still leads.
    newer = await make("newer mark", "2026-01-01T00:00:00Z", "2026-03-02T00:00:00Z", null);
    older = await make("older mark", "2026-02-01T00:00:00Z", "2026-03-01T00:00:00Z", "https://github.com/example/older");
    plain = await make("plain", "2026-02-10T00:00:00Z", null, "https://github.com/example/plain");
  });

  afterAll(async () => {
    await db().person.deleteMany({ where: { id: owner } });
  });

  // The saved view holds only this test's projects, so other rows in the database cannot change the order.
  test("marked projects come first and say so", async () => {
    const feed = await loadFeedPage(owner, { q: "", track: null, saved: true }, 0);
    expect(feed.cards.map((card) => card.id)).toEqual([newer, older, plain]);
    expect(feed.cards.map((card) => card.flagship)).toEqual([true, true, false]);
    expect(feed.total).toBe(3);
  });

  test("a later page carries on from the same order", async () => {
    const feed = await loadFeedPage(owner, { q: "", track: null, saved: true }, 2);
    expect(feed.cards.map((card) => card.id)).toEqual([plain]);
  });

  test("search words keep the ranked order", async () => {
    const feed = await loadFeedPage(owner, { q: RUN, track: null, saved: false }, 0);
    expect(feed.cards.map((card) => card.id)).toEqual([plain, older, newer]);
  });
});
