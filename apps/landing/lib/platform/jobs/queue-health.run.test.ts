import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realDb from "../db";

// runQueueHealth against a small project list in memory. The fake honours the status list and a heldAt: null filter, so a read
// that forgets to leave held ships out counts them.
type Ship = { status: string; submittedAt: Date | null; reshippedAt: Date | null; assignedTo: string | null; heldAt: Date | null; proposedBanBy: string | null };
let ships: Ship[] = [];
const matches = (ship: Ship, where: { status?: unknown; heldAt?: unknown }) => {
  const status = where.status;
  const statusOk = typeof status === "string" ? ship.status === status : status && typeof status === "object" ? (status as { in: string[] }).in.includes(ship.status) : true;
  const heldOk = where.heldAt === null ? ship.heldAt === null : true;
  return statusOk && heldOk;
};
const fake = {
  project: {
    count: async ({ where }: { where: { status?: unknown; heldAt?: unknown } }) => ships.filter((s) => matches(s, where)).length,
    findMany: async ({ where }: { where: { status?: unknown; heldAt?: unknown } }) => ships.filter((s) => matches(s, where)),
    findFirst: async ({ where }: { where: { status?: unknown; heldAt?: unknown } }) =>
      ships.filter((s) => matches(s, where) && s.submittedAt).sort((a, b) => a.submittedAt!.getTime() - b.submittedAt!.getTime())[0] ?? null,
  },
  botOutbox: { count: async () => 0 },
};

mock.module("../db", () => ({ ...realDb, db: () => fake }));
const { runQueueHealth } = await import("./jobs/queue-health");

afterAll(() => {
  mock.module("../db", () => realDb);
  mock.restore();
});

const DAY = 86_400_000;
const now = new Date(Date.UTC(2026, 10, 19, 12, 0, 0));
const ship = (daysAgo: number, heldAt: Date | null = null): Ship => ({
  status: "submitted",
  submittedAt: new Date(now.getTime() - daysAgo * DAY),
  reshippedAt: null,
  assignedTo: null,
  heldAt,
  proposedBanBy: null,
});

describe("runQueueHealth", () => {
  test("the oldest waiting ship leaves held ships out, as the queue count does", async () => {
    ships = [ship(10, now), ship(2)];
    const summary = (await runQueueHealth(now)) as { oldestFirstPassDays?: number; overdueFirstPass?: number };
    expect(summary.oldestFirstPassDays).toBe(2);
    expect(summary.overdueFirstPass).toBe(1);
  });
});
