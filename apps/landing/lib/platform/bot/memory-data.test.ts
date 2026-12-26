import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realAudit from "../audit";
import * as realDb from "../db";

// In-memory stand-in for the Prisma client. It evaluates the where clauses this module uses, so the tests check what the
// database would keep, and it records the lock keys and the transactions.
type Fact = { id: string; slackId: string; text: string; sourceTs: string; createdAt: Date; updatedAt: Date };
type Consent = { slackId: string; optedIn: boolean };

let facts: Fact[] = [];
let consents = new Map<string, Consent>();
let locks: string[] = [];
let transactions = 0;
let audits: Array<Record<string, unknown>> = [];
let calls: string[] = [];

type Where = { slackId?: string; id?: string; updatedAt?: { lt: Date } };

function matches(fact: Fact, where: Where = {}): boolean {
  const { slackId = fact.slackId, id = fact.id, updatedAt } = where;
  if (fact.slackId !== slackId) return false;
  if (fact.id !== id) return false;
  return updatedAt === undefined || fact.updatedAt < updatedAt.lt;
}

const byAge = (a: Fact, b: Fact) => a.createdAt.getTime() - b.createdAt.getTime();

const client = {
  $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
    transactions += 1;
    return fn(client);
  },
  $executeRaw: (_strings: TemplateStringsArray, ...values: unknown[]) => {
    locks.push(String(values[0]));
    return Promise.resolve(0);
  },
  botMemoryConsent: {
    findUnique: async ({ where }: { where: { slackId: string } }) => consents.get(where.slackId) ?? null,
    upsert: async ({ where, update, create }: { where: { slackId: string }; update: { optedIn: boolean }; create: Consent }) => {
      calls.push("consent.upsert");
      const row = consents.get(where.slackId) ?? create;
      const next = { ...row, ...update };
      consents.set(where.slackId, next);
      return next;
    },
  },
  botMemoryFact: {
    findMany: async ({ where }: { where: Where }) => facts.filter((f) => matches(f, where)).sort(byAge),
    deleteMany: async ({ where }: { where: Where }) => {
      calls.push("facts.deleteMany");
      const before = facts.length;
      facts = facts.filter((f) => !matches(f, where));
      return { count: before - facts.length };
    },
  },
};

mock.module("../db", () => ({ ...realDb, db: () => client }));
mock.module("../audit", () => ({
  ...realAudit,
  recordAudit: async (_tx: unknown, input: Record<string, unknown>) => {
    audits.push(input);
  },
}));
afterAll(() => mock.restore());

const memory = await import("./memory-data");
const PERSON = "U0123456789";
const OTHER = "U9876543210";
const NOW = new Date("2026-12-07T12:00:00.000Z");

function seed(slackId: string, count: number, updated = NOW): void {
  for (let i = 0; i < count; i++) {
    const at = new Date(Date.parse("2026-11-01T00:00:00.000Z") + i * 60_000);
    facts.push({ id: `${slackId}-${i}`, slackId, text: `fact ${i}`, sourceTs: "1765100000.000100", createdAt: at, updatedAt: updated });
  }
}

beforeEach(() => {
  facts = [];
  consents = new Map();
  locks = [];
  transactions = 0;
  audits = [];
  calls = [];
});

describe("consent", () => {
  test("opting out deletes every fact for that person in the same transaction as the change", async () => {
    seed(PERSON, 3);
    seed(OTHER, 2);
    await memory.setConsent(PERSON, false);
    expect(transactions).toBe(1);
    expect(locks).toEqual([`bot-memory:${PERSON}`]);
    expect(facts.map((f) => f.slackId)).toEqual([OTHER, OTHER]);
    expect(consents.get(PERSON)?.optedIn).toBe(false);
  });
});

describe("reads, forgetting and the view audit", () => {
  test("memoryFor shows consent and the person's facts only", async () => {
    consents.set(PERSON, { slackId: PERSON, optedIn: true });
    seed(PERSON, 1);
    seed(OTHER, 1);
    const view = await memory.memoryFor(PERSON);
    expect(view.optedIn).toBe(true);
    expect(view.facts.map((f) => f.id)).toEqual([`${PERSON}-0`]);
  });

  test("memory reads as on until someone turns it off", async () => {
    expect((await memory.memoryFor(PERSON)).optedIn).toBe(true);
    consents.set(PERSON, { slackId: PERSON, optedIn: false });
    expect((await memory.memoryFor(PERSON)).optedIn).toBe(false);
  });

  test("forgetting another person's fact id removes nothing", async () => {
    seed(OTHER, 1);
    expect(await memory.forgetFacts(PERSON, `${OTHER}-0`)).toBe(0);
    expect(facts).toHaveLength(1);
  });

  test("forgetting without an id removes every fact for that person", async () => {
    seed(PERSON, 3);
    seed(OTHER, 1);
    expect(await memory.forgetFacts(PERSON, null)).toBe(3);
    expect(facts.map((f) => f.slackId)).toEqual([OTHER]);
  });

  test("the view audit row carries the reason and ids, not the facts", async () => {
    await memory.recordMemoryView(OTHER, PERSON, "Checking a report");
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ actorId: `slack:${OTHER}`, action: "bot.memory.view", targetId: PERSON, reason: "Checking a report" });
  });

});

describe("retention", () => {
  test("deletes facts last updated more than 180 days ago", async () => {
    seed(PERSON, 1, new Date("2026-06-01T00:00:00.000Z"));
    seed(OTHER, 1, NOW);
    expect(await memory.cleanupBotMemory(NOW)).toBe(1);
    expect(facts.map((f) => f.slackId)).toEqual([OTHER]);
  });
});
