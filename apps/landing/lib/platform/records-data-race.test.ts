import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

type Payout = {
  id: string;
  reviewerId: string;
  projectId: string | null;
  kind: string;
  amountOre: number;
  status: string;
  createdAt: Date;
  paidAt: Date | null;
};

let row: Payout;
let pendingReads = 0;
let releasePendingReads: () => void = () => {};
let pendingReadBarrier: Promise<void>;
let auditWrites = 0;
let ageExceptions: { id: string; personId: string }[] = [];
let ageExceptionReads = 0;
let releaseAgeExceptionReads: () => void = () => {};
let ageExceptionReadBarrier: Promise<void>;
let personLockTail: Promise<void> = Promise.resolve();
const payoutGroups = [
  { reviewerId: "reviewer-a", status: "paid", _sum: { amountTenths: 200 } },
  { reviewerId: "reviewer-a", status: "pending", _sum: { amountTenths: 50 } },
];
const payoutGroupBy = mock(async () => payoutGroups);
const payoutFindMany = mock(async () => [
  { reviewerId: "reviewer-a", status: "paid", amountOre: 20 },
  { reviewerId: "reviewer-a", status: "pending", amountOre: 5 },
]);

const findUnique = mock(async ({ where }: { where: { id: string } }) => {
  const snapshot = { ...row };
  if (snapshot.id === where.id && snapshot.status === "pending" && pendingReads < 2) {
    pendingReads += 1;
    if (pendingReads === 2) releasePendingReads();
    await pendingReadBarrier;
  }
  return snapshot.id === where.id ? snapshot : null;
});

const update = mock(async ({ data }: { data: Partial<Payout> }) => {
  row = { ...row, ...data };
  return { ...row };
});

const updateMany = mock(async ({ where, data }: { where: { id: string; status: string }; data: Partial<Payout> }) => {
  if (row.id !== where.id || row.status !== where.status) return { count: 0 };
  row = { ...row, ...data };
  return { count: 1 };
});

async function acquirePersonLock(): Promise<() => void> {
  const previous = personLockTail;
  let release = () => {};
  personLockTail = new Promise((resolve) => { release = resolve; });
  await previous;
  return release;
}

function transactionClient() {
  let personLocked = false;
  let releasePerson: (() => void) | null = null;
  const client = {
    $queryRaw: async () => {
      if (personLocked) return;
      releasePerson = await acquirePersonLock();
      personLocked = true;
    },
    reviewPayout: { findUnique, update, updateMany },
    person: { findUnique: async () => ({ id: "builder-1" }) },
    ageException: {
      findFirst: async ({ where }: { where: { personId: string } }) => {
        const found = ageExceptions.find((exception) => exception.personId === where.personId);
        if (!personLocked && ageExceptionReads < 2) {
          ageExceptionReads += 1;
          if (ageExceptionReads === 2) releaseAgeExceptionReads();
          await ageExceptionReadBarrier;
        }
        return found ? { id: found.id } : null;
      },
      create: async ({ data }: { data: { personId: string } }) => {
        const created = { id: `age-${ageExceptions.length + 1}`, personId: data.personId };
        ageExceptions.push(created);
        return created;
      },
    },
    project: { findUnique: async () => null },
    auditEvent: { create: async () => { auditWrites += 1; } },
  };
  return { client, release: () => releasePerson?.() };
}

const prisma = {
  reviewPayout: { groupBy: payoutGroupBy, findMany: payoutFindMany },
  $transaction: async <T>(work: (client: ReturnType<typeof transactionClient>["client"]) => Promise<T>) => {
    const transaction = transactionClient();
    try {
      return await work(transaction.client);
    } finally {
      transaction.release();
    }
  },
};

mock.module("./db", () => ({ db: () => prisma }));

const { grantAgeException, markReviewPayoutPaid, reviewerPayoutTotalsFromDb } = await import("./records-data");
afterAll(() => mock.restore());

beforeEach(() => {
  row = {
    id: "payout-1",
    reviewerId: "reviewer-1",
    projectId: "project-1",
    kind: "approve",
    amountOre: 2,
    status: "pending",
    createdAt: new Date("2026-12-01T00:00:00Z"),
    paidAt: null,
  };
  pendingReads = 0;
  auditWrites = 0;
  ageExceptions = [];
  ageExceptionReads = 0;
  personLockTail = Promise.resolve();
  pendingReadBarrier = new Promise((resolve) => { releasePendingReads = resolve; });
  ageExceptionReadBarrier = new Promise((resolve) => { releaseAgeExceptionReads = resolve; });
  payoutGroupBy.mockClear();
  payoutFindMany.mockClear();
  findUnique.mockClear();
  update.mockClear();
  updateMany.mockClear();
});

describe("review payout settlement", () => {
  test("only one concurrent request can mark a pending payout paid", async () => {
    const results = await Promise.allSettled([
      markReviewPayoutPaid(row.id, "owner-1"),
      markReviewPayoutPaid(row.id, "owner-2"),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(row.status).toBe("paid");
    expect(auditWrites).toBe(1);
  });

  test("payout totals aggregate in the database instead of loading every history row", async () => {
    const totals = await reviewerPayoutTotalsFromDb();

    expect(payoutGroupBy).toHaveBeenCalledWith({
      by: ["reviewerId", "status"],
      where: { status: { in: ["paid", "pending"] } },
      _sum: { amountTenths: true },
    });
    expect(payoutFindMany).not.toHaveBeenCalled();
    expect(totals.get("reviewer-a")).toEqual({ paidOre: 20, pendingOre: 5, paidUsdCents: 870, pendingUsdCents: 218 });
  });
});

describe("age exception grants", () => {
  test("only one concurrent exception may be granted to a builder", async () => {
    const results = await Promise.allSettled([
      grantAgeException("builder", "The participant shipped before turning nineteen.", "owner-1"),
      grantAgeException("builder", "The participant shipped before turning nineteen.", "owner-2"),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(ageExceptions).toHaveLength(1);
  });
});
