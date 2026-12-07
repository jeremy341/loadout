import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { PrismaClient } from "../../generated/prisma/client";
import { queueOrderAlerts } from "./order-alerts-data";

// The database client is passed in, so the real code runs against this in-memory stand-in and no module is replaced.
type Fulfiller = { personId: string; alertsOn: boolean; person: { slackId: string | null; bannedAt: Date | null } };
type OutboxRow = { id: string; kind: string; slackId: string; text: string; href: string | null; dedupeKey: string };

let fulfillers: Fulfiller[] = [];
let orderReads = 0;
let outbox: OutboxRow[] = [];
let failReads = false;
let failEnqueues = false;

const order = {
  number: "LO-1101",
  createdAt: new Date("2026-12-07T10:30:00.000Z"),
  lines: [
    { quantity: 2, item: { name: "Sticker pack" } },
    { quantity: 1, item: { name: "Hoodie" } },
  ],
};

const fake = {
  shopOrder: {
    findUnique: async () => {
      orderReads += 1;
      if (failReads) throw new Error("database detail that must not leak");
      return order;
    },
  },
  fulfiller: {
    findMany: async ({ where }: { where: { alertsOn: true; personId: { not: string } } }) =>
      fulfillers.filter((row) => row.alertsOn === where.alertsOn && row.personId !== where.personId.not),
  },
  botOutbox: {
    upsert: async ({ where, create }: { where: { dedupeKey: string }; create: Omit<OutboxRow, "id"> }) => {
      if (failEnqueues && create.slackId === "U00000001") throw new Error(create.slackId);
      const existing = outbox.find((row) => row.dedupeKey === where.dedupeKey);
      if (existing) return { id: existing.id };
      const row: OutboxRow = { id: `o${outbox.length + 1}`, ...create };
      outbox.push(row);
      return { id: row.id };
    },
  },
};

const client = fake as unknown as PrismaClient;
const ON = { LOADOUT_ORDER_ALERTS: "on" } as Record<string, string | undefined>;

beforeEach(() => {
  fulfillers = [
    { personId: "buyer", alertsOn: true, person: { slackId: "U00000009", bannedAt: null } },
    { personId: "f1", alertsOn: true, person: { slackId: "U00000001", bannedAt: null } },
    { personId: "f2", alertsOn: true, person: { slackId: "U00000002", bannedAt: new Date("2026-12-01T00:00:00.000Z") } },
    { personId: "f3", alertsOn: true, person: { slackId: "U00000003", bannedAt: null } },
    { personId: "off", alertsOn: false, person: { slackId: "U00000004", bannedAt: null } },
  ];
  orderReads = 0;
  outbox = [];
  failReads = false;
  failEnqueues = false;
});

describe("queueOrderAlerts", () => {
  test("with the switch off, nothing is read and nothing is queued", async () => {
    await queueOrderAlerts("ord1", "buyer", {}, client);
    expect(orderReads).toBe(0);
    expect(outbox).toEqual([]);
  });

  test("queues one direct message per opted-in fulfiller who is not banned and not the buyer, with only the order facts", async () => {
    await queueOrderAlerts("ord1", "buyer", ON, client);
    expect(outbox).toEqual([
      {
        id: "o1",
        kind: "notice:order-alert",
        slackId: "U00000001",
        text: "Order LO-1101 placed: 2 x Sticker pack, 1 x Hoodie (2026-12-07 10:30 UTC)",
        href: null,
        dedupeKey: "notice:order-alert:ord1:f1",
      },
      {
        id: "o2",
        kind: "notice:order-alert",
        slackId: "U00000003",
        text: "Order LO-1101 placed: 2 x Sticker pack, 1 x Hoodie (2026-12-07 10:30 UTC)",
        href: null,
        dedupeKey: "notice:order-alert:ord1:f3",
      },
    ]);
  });

  test("a second run for the same order queues nothing new", async () => {
    await queueOrderAlerts("ord1", "buyer", ON, client);
    await queueOrderAlerts("ord1", "buyer", ON, client);
    expect(outbox).toHaveLength(2);
  });

  test("a failed read is logged and never thrown, so the order still stands", async () => {
    failReads = true;
    await expect(queueOrderAlerts("ord1", "buyer", ON, client)).resolves.toBeUndefined();
    expect(outbox).toEqual([]);
  });
});

// No client is passed here and DATABASE_URL is unset, so any call that reaches db() throws.
describe("queueOrderAlerts with no database configured", () => {
  const savedUrl = process.env.DATABASE_URL;
  beforeEach(() => {
    delete process.env.DATABASE_URL;
  });
  afterAll(() => {
    if (savedUrl !== undefined) process.env.DATABASE_URL = savedUrl;
  });

  test("with the switch off, nothing reaches the database", async () => {
    await expect(queueOrderAlerts("ord1", "buyer", {})).resolves.toBeUndefined();
  });

  test("with the switch on, a database that cannot be reached is logged and never thrown", async () => {
    await expect(queueOrderAlerts("ord1", "buyer", ON)).resolves.toBeUndefined();
  });
});

test("one enqueue failure leaves remaining recipients queued and logs only a count", async () => {
  failEnqueues = true;
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  try {
    await queueOrderAlerts("ord1", "buyer", ON, client);
    expect(outbox.map((row) => row.slackId)).toEqual(["U00000003"]);
    expect(warn.mock.calls).toEqual([["order_alert.not_queued", { count: 1 }]]);
  } finally {
    warn.mockRestore();
  }
});
