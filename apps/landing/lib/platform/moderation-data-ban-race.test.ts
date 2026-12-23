import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

const now = new Date("2026-12-19T12:00:00.000Z");
const expiredBan = { id: "expired-ban", liftedAt: null, expiresAt: new Date("2026-12-18T12:00:00.000Z") };
const activeBan = { id: "active-ban", liftedAt: null, expiresAt: new Date("2026-12-20T12:00:00.000Z") };

let person: { id: string; bannedAt: Date | null; banReason?: string | null };
let personLocked: boolean;
let auditRows: unknown[];
const updatePerson = mock(async ({ data }: { data: Partial<typeof person> }) => {
  person = { ...person, ...data };
  return { count: 1 };
});

const transactionClient = {
  $queryRaw: async () => {
    personLocked = true;
    return [];
  },
  person: {
    findUnique: async () => ({ ...person }),
    updateMany: updatePerson,
  },
  ban: {
    findMany: async () => personLocked ? [expiredBan, activeBan] : [expiredBan],
  },
  auditEvent: {
    create: async ({ data }: { data: unknown }) => { auditRows.push(data); },
  },
};

const prisma = {
  person: { findUnique: async () => ({ ...person }) },
  ban: { findMany: transactionClient.ban.findMany },
  $transaction: async <T>(work: (tx: typeof transactionClient) => Promise<T>) => work(transactionClient),
};

mock.module("./db", () => ({ db: () => prisma as never }));

const { releaseExpiredBan } = await import("./moderation-data");
afterAll(() => mock.restore());

beforeEach(() => {
  person = { id: "builder-1", bannedAt: new Date("2026-12-01T12:00:00.000Z"), banReason: "expired ban" };
  personLocked = false;
  auditRows = [];
  updatePerson.mockClear();
});

describe("releaseExpiredBan concurrency", () => {
  test("rechecks open bans under the person lock before clearing the ban flag", async () => {
    expect(await releaseExpiredBan(person.id, now)).toBe(false);
    expect(personLocked).toBe(true);
    expect(person.bannedAt).not.toBeNull();
    expect(updatePerson).not.toHaveBeenCalled();
    expect(auditRows).toHaveLength(0);
  });
});
