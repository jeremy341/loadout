import { afterAll, expect, mock, test } from "bun:test";

// The "Banned only" read, against a stand-in client: the ban ids must narrow both the count and the page, so paging stays right.
const realDb = { ...(await import("@/lib/platform/db")) };
const wheres: unknown[] = [];
const ban = { id: "b1", personId: "p1", bannedById: "o1", reason: "x", createdAt: new Date(), liftedAt: null, liftedById: null, expiresAt: null };
const person = {
  count: async ({ where }: { where: unknown }) => (wheres.push(where), 30),
  findMany: async ({ where, skip }: { where: unknown; skip?: number }) => (skip === undefined ? [] : (wheres.push({ where, skip }), [])),
};
mock.module("@/lib/platform/db", () => ({
  ...realDb,
  databaseConfigured: () => true,
  db: () => ({ person, ban: { count: async () => 1, findMany: async () => [ban] } }),
}));
afterAll(() => {
  mock.module("@/lib/platform/db", () => realDb);
});

const { pagePlayers } = await import("./playerList");

test("banned only narrows the count and the page to banned builders, with the search", async () => {
  const found = await pagePlayers("Ada", "2", 25, true);
  expect([found.total, found.page]).toEqual([30, 2]);
  const named = [{ displayName: { contains: "ada", mode: "insensitive" } }, { handle: { contains: "ada", mode: "insensitive" } }];
  const where = { OR: named, id: { in: ["p1"] } };
  expect(wheres).toEqual([where, { where, skip: 25 }]);
});
