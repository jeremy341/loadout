import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

// One row per credited project (credited-progress-data.ts), never the journal or ledger history behind it. The teammate's project
// adds hours but not to the approved project count, and an owned project with no approved time yet does not count either.
const projectGroups = [
  { track: "Tools", approvedMinutes: BigInt(1380), owned: true },
  { track: "Systems", approvedMinutes: BigInt(1380), owned: true },
  { track: "Compute", approvedMinutes: BigInt(1380), owned: true },
  { track: "Hardware", approvedMinutes: BigInt(1200), owned: true },
  { track: "Hardware", approvedMinutes: BigInt(180), owned: false },
  { track: "Tools", approvedMinutes: BigInt(0), owned: true },
];
const projectFindMany = mock(async () => [
  { track: "Tools", approvedMinutes: 1380 },
  { track: "Systems", approvedMinutes: 1380 },
  { track: "Compute", approvedMinutes: 1380 },
  { track: "Hardware", approvedMinutes: 1380 },
]);
const projectAggregate = mock(async (strings: TemplateStringsArray, personId: string) => {
  void strings;
  void personId;
  return projectGroups;
});
const requisitionFindMany = mock(async () => [
  { track: "Tools" },
  { track: "Systems" },
  { track: "Compute" },
  { track: "Hardware" },
]);
const requisitionGroupBy = mock(async () => [
  { track: "Tools", _count: { _all: 1 } },
  { track: "Systems", _count: { _all: 1 } },
  { track: "Compute", _count: { _all: 1 } },
  { track: "Hardware", _count: { _all: 1 } },
]);

type QuoteOrder = {
  id: string;
  personId: string;
  status: string;
  currentQuoteId: string;
  currentQuote: {
    id: string;
    version: number;
    exactItem: string;
    baseOre: number;
    tracks: string[];
    discountPercent: number;
    priceWithoutRequisitionOre: number;
    requisitionEligible: boolean;
    priceWithRequisitionOre: number;
    discountNote: string;
    requisitionNote: string;
    deliveryTerms: string;
  };
  acceptance: null;
};

const orders = new Map<string, QuoteOrder>();
let confirmedBalance = 500;
let debits: number[] = [];
let concurrentBalanceReads = 0;
let releaseBalanceReads: () => void = () => {};
let balanceReadBarrier: Promise<void>;
let personLockTail: Promise<void> = Promise.resolve();

async function acquirePersonLock(): Promise<() => void> {
  const previous = personLockTail;
  let release = () => {};
  personLockTail = new Promise((resolve) => { release = resolve; });
  await previous;
  return release;
}

function quoteOrder(id: string): QuoteOrder {
  const quoteId = `quote-${id}`;
  return {
    id,
    personId: "person-1",
    status: "quoted",
    currentQuoteId: quoteId,
    currentQuote: {
      id: quoteId,
      version: 1,
      exactItem: "GPU board",
      baseOre: 400,
      tracks: ["Compute"],
      discountPercent: 0,
      priceWithoutRequisitionOre: 400,
      requisitionEligible: false,
      priceWithRequisitionOre: 400,
      discountNote: "No track discount.",
      requisitionNote: "No Requisition applied.",
      deliveryTerms: "Staff will confirm delivery details.",
    },
    acceptance: null,
  };
}

function transactionClient() {
  let personLocked = false;
  let releasePerson: (() => void) | null = null;
  const client = {
    $queryRaw: async (strings: TemplateStringsArray) => {
      if (strings.join("").includes('FROM "Person"') && !personLocked) {
        releasePerson = await acquirePersonLock();
        personLocked = true;
      }
      return [];
    },
    person: { findUnique: async () => ({ bannedAt: null }) },
    customOrder: {
      findFirst: async ({ where }: { where: { id: string } }) => orders.get(where.id) ?? null,
      findUnique: async ({ where }: { where: { id: string } }) => orders.get(where.id) ?? null,
      updateMany: async ({ where, data }: { where: { id: string; personId?: string; status: string; currentQuoteId?: string }; data: { status: string } }) => {
        const order = orders.get(where.id);
        if (!order || (where.personId && order.personId !== where.personId) || order.status !== where.status || (where.currentQuoteId && order.currentQuoteId !== where.currentQuoteId)) return { count: 0 };
        order.status = data.status;
        return { count: 1 };
      },
    },
    ledgerEntry: {
      groupBy: async () => {
        const snapshot = confirmedBalance;
        if (!personLocked && concurrentBalanceReads < 2) {
          concurrentBalanceReads += 1;
          if (concurrentBalanceReads === 2) releaseBalanceReads();
          await balanceReadBarrier;
        }
        return [{ status: "confirmed", _sum: { amountOre: snapshot } }];
      },
      create: async ({ data }: { data: { amountOre: number } }) => {
        confirmedBalance += data.amountOre;
        debits.push(data.amountOre);
      },
    },
    requisitionUse: { create: async () => {}, groupBy: async () => [] },
    customOrderAcceptance: { create: async () => {} },
    customOrderEvent: { create: async () => {} },
    auditEvent: { create: async () => {} },
  };
  return { client, release: () => releasePerson?.() };
}

const prisma = {
  $queryRaw: projectAggregate,
  project: { findMany: projectFindMany, count: async () => 1 },
  person: { findUnique: async () => ({ bannedAt: null }) },
  notificationPref: { findMany: async () => [] },
  notification: { create: async () => {} },
  requisitionUse: { findMany: requisitionFindMany, groupBy: requisitionGroupBy },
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

const { acceptCustomOrder, declineCustomOrder, customOrderEligibilityForPerson, customOrderRequisitionsForPerson } = await import("./custom-orders-data");
afterAll(() => mock.restore());

beforeEach(() => {
  projectFindMany.mockClear();
  projectAggregate.mockClear();
  requisitionFindMany.mockClear();
  requisitionGroupBy.mockClear();
  orders.clear();
  confirmedBalance = 500;
  debits = [];
  concurrentBalanceReads = 0;
  personLockTail = Promise.resolve();
  balanceReadBarrier = new Promise((resolve) => { releaseBalanceReads = resolve; });
});

describe("Custom Order progress reads", () => {
  test("aggregates approved projects and used Requisitions instead of materializing their histories", async () => {
    const eligibility = await customOrderEligibilityForPerson("person-1");
    const available = await customOrderRequisitionsForPerson("person-1");

    expect(eligibility.approvedProjectCount).toBe(4);
    expect(projectAggregate).toHaveBeenCalledTimes(2);
    expect(projectAggregate.mock.calls[0]?.[1]).toBe("person-1");
    expect(requisitionGroupBy).toHaveBeenCalledTimes(1);
    expect(requisitionGroupBy).toHaveBeenCalledWith({
      by: ["track"],
      where: { personId: "person-1", OR: [{ orderId: null }, { order: { status: { not: "cancelled" } } }] },
      _count: { _all: true },
    });
    expect(available).toEqual({ Tools: 0, Systems: 0, Compute: 0, Hardware: 0 });
    expect(projectFindMany).not.toHaveBeenCalled();
    expect(requisitionFindMany).not.toHaveBeenCalled();
  });
});

describe("Custom Order balance concurrency", () => {
  test("serializes two different quote acceptances against one confirmed balance", async () => {
    const first = quoteOrder("order-a");
    const second = quoteOrder("order-b");
    orders.set(first.id, first);
    orders.set(second.id, second);

    const results = await Promise.all([
      acceptCustomOrder({ orderId: first.id, personId: "person-1", quoteId: first.currentQuoteId, useRequisition: false }, { LOADOUT_CUSTOM_ORDERS_ENABLED: "on" } as unknown as NodeJS.ProcessEnv),
      acceptCustomOrder({ orderId: second.id, personId: "person-1", quoteId: second.currentQuoteId, useRequisition: false }, { LOADOUT_CUSTOM_ORDERS_ENABLED: "on" } as unknown as NodeJS.ProcessEnv),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.code === "insufficient_ore")).toHaveLength(1);
    expect(debits).toEqual([-400]);
    expect(confirmedBalance).toBe(100);
  });
});

describe("Custom Order staff decline", () => {
  for (const status of ["changes_requested", "quoted"]) {
    test(`closes a ${status} request without touching the ledger`, async () => {
      orders.set("order-1", { ...quoteOrder("order-1"), status });
      expect(await declineCustomOrder("order-1", "owner-1", "The builder never answered us.", { LOADOUT_CUSTOM_ORDERS_ENABLED: "on" } as unknown as NodeJS.ProcessEnv)).toMatchObject({ ok: true });
      expect(orders.get("order-1")?.status).toBe("declined");
      expect(debits).toEqual([]);
      expect(await acceptCustomOrder({ orderId: "order-1", personId: "person-1", quoteId: "quote-order-1", useRequisition: false }, { LOADOUT_CUSTOM_ORDERS_ENABLED: "on" } as unknown as NodeJS.ProcessEnv)).toMatchObject({ ok: false, code: "illegal_transition" });
    });
  }
});
