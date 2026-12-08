import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realDb from "../db";

// Stand-in for the Prisma client: each table records the rows it was asked to delete, and the transaction count shows whether
// the three deletes shared one transaction.
let calls: string[] = [];
let transactions = 0;
let personSlackId: string | null = "U0123456789";

const client = {
  $transaction: async (fn: (tx: typeof client) => Promise<unknown>) => {
    transactions += 1;
    return fn(client);
  },
  $executeRaw: async (_sql: TemplateStringsArray, key: string) => {
    calls.push(`lock:${key}`);
    return 1;
  },
  person: {
    findUnique: async ({ where }: { where: { id: string } }) => {
      calls.push(`person.findUnique:${where.id}`);
      return { slackId: personSlackId };
    },
  },
  botMemoryFact: {
    deleteMany: async ({ where }: { where: { slackId: string } }) => {
      calls.push(`facts:${where.slackId}`);
      return { count: 4 };
    },
  },
  botMemoryConsent: {
    deleteMany: async ({ where }: { where: { slackId: string } }) => {
      calls.push(`consent:${where.slackId}`);
      return { count: 1 };
    },
  },
  botStyleOptOut: {
    deleteMany: async ({ where }: { where: { slackId: string } }) => {
      calls.push(`optout:${where.slackId}`);
      return { count: 0 };
    },
  },
  botJob: { deleteMany: async ({ where }: { where: { ownerSlackId: string } }) => { calls.push(`jobs:${where.ownerSlackId}`); return { count: 0 }; } },
  botOutbox: { deleteMany: async ({ where }: { where: { slackId: string } }) => { calls.push(`outbox:${where.slackId}`); return { count: 0 }; } },
  botHelper: {
    deleteMany: async ({ where }: { where: { slackId: string } }) => { calls.push(`helpers:${where.slackId}`); return { count: 0 }; },
    updateMany: async ({ where }: { where: { addedBy: string } }) => { calls.push(`helper-authors:${where.addedBy}`); return { count: 0 }; },
  },
  botFact: { updateMany: async ({ where }: { where: { addedBy: string } }) => { calls.push(`fact-authors:${where.addedBy}`); return { count: 0 }; } },
};

mock.module("../db", () => ({ ...realDb, db: () => client }));
afterAll(() => mock.restore());

const { deleteBotDataForPerson, deleteBotDataForSlackId } = await import("./erasure-data");

beforeEach(() => {
  calls = [];
  transactions = 0;
  personSlackId = "U0123456789";
});

describe("deleteBotDataForSlackId", () => {
  test("takes the person's lock and removes their Slack-keyed data in one transaction", async () => {
    const out = await deleteBotDataForSlackId("U0123456789");
    expect(transactions).toBe(1);
    expect(calls).toEqual([
      "lock:bot-memory:U0123456789",
      "facts:U0123456789",
      "consent:U0123456789",
      "optout:U0123456789",
      "jobs:U0123456789",
      "outbox:U0123456789",
      "helpers:U0123456789",
      "helper-authors:U0123456789",
      "fact-authors:U0123456789",
    ]);
    expect(out).toEqual({ memoryFacts: 4, memoryConsent: 1, styleOptOut: 0 });
  });
});

describe("deleteBotDataForPerson", () => {
  test("reads the person's Slack id first and deletes by it", async () => {
    await deleteBotDataForPerson("person_1");
    expect(calls[0]).toBe("person.findUnique:person_1");
    expect(calls).toContain("facts:U0123456789");
  });

  test("a person with no Slack id has nothing held by the bot to delete", async () => {
    personSlackId = null;
    const out = await deleteBotDataForPerson("person_2");
    expect(out).toEqual({ memoryFacts: 0, memoryConsent: 0, styleOptOut: 0 });
    expect(transactions).toBe(0);
  });
});
