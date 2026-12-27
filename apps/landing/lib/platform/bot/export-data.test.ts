import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realDb from "../db";

// In-memory stand-in for the Prisma client. It records each read with its key, so the tests show that every lookup is for the
// person's own Slack id and that no read happens for a person without one.
type Fact = { id: string; slackId: string; text: string; sourceTs: string; createdAt: Date; updatedAt: Date };
let consent: { slackId: string; optedIn: boolean } | null = null;
let optOut: { slackId: string } | null = null;
let facts: Fact[] = [];
let calls: string[] = [];
let factOrders: unknown[] = [];

const client = {
  botMemoryConsent: {
    findUnique: async ({ where }: { where: { slackId: string } }) => {
      calls.push(`consent:${where.slackId}`);
      return consent;
    },
  },
  botMemoryFact: {
    findMany: async ({ where, orderBy }: { where: { slackId: string }; orderBy: unknown }) => {
      calls.push(`facts:${where.slackId}`);
      factOrders.push(orderBy);
      return facts.filter((fact) => fact.slackId === where.slackId);
    },
  },
  botStyleOptOut: {
    findUnique: async ({ where }: { where: { slackId: string } }) => {
      calls.push(`optout:${where.slackId}`);
      return optOut;
    },
  },
};

mock.module("../db", () => ({ ...realDb, db: () => client }));
afterAll(() => mock.restore());

const { botExportFor } = await import("./export-data");
const SLACK = "U0123456789";
const OTHER = "U9876543210";

beforeEach(() => {
  consent = null;
  optOut = null;
  facts = [];
  calls = [];
  factOrders = [];
});

describe("botExportFor", () => {
  test("a person with no Slack id reads nothing and exports the empty values", async () => {
    expect(await botExportFor(null)).toEqual({ memoryConsent: false, memoryFacts: [], styleOptOut: false });
    expect(calls).toEqual([]);
  });

  test("reads only the person's own rows, keyed by their Slack id", async () => {
    consent = { slackId: SLACK, optedIn: true };
    optOut = { slackId: SLACK };
    facts = [{ id: "m1", slackId: SLACK, text: "Hosts the Tuesday build night", sourceTs: "1.1", createdAt: new Date("2026-12-01T10:00:00.000Z"), updatedAt: new Date("2026-12-03T10:00:00.000Z") }];
    expect(await botExportFor(SLACK)).toEqual({
      memoryConsent: true,
      memoryFacts: [{ text: "Hosts the Tuesday build night", createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-03T10:00:00.000Z" }],
      styleOptOut: true,
    });
    expect(calls.sort()).toEqual([`consent:${SLACK}`, `facts:${SLACK}`, `optout:${SLACK}`].sort());
  });

  test("another person's facts are never included", async () => {
    facts = [{ id: "m2", slackId: OTHER, text: "Someone else", sourceTs: "1.2", createdAt: new Date(), updatedAt: new Date() }];
    expect((await botExportFor(SLACK)).memoryFacts).toEqual([]);
  });

  test("asks for the facts oldest first", async () => {
    await botExportFor(SLACK);
    expect(factOrders).toEqual([{ createdAt: "asc" }]);
  });

  test("a person who changed nothing exports memory as on, which is the default, and no opt-out", async () => {
    expect(await botExportFor(SLACK)).toEqual({ memoryConsent: true, memoryFacts: [], styleOptOut: false });
  });
});
