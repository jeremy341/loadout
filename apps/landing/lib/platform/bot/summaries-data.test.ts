import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realAudit from "../audit";
import * as realDb from "../db";

type Call = { op: string; args: Record<string, unknown> };
let calls: Call[] = [];
let audits: Array<Record<string, unknown>> = [];
let removed = 2;

const client = {
  $transaction: async (fn: (tx: typeof client) => Promise<unknown>) => fn(client),
  botChannelSummary: {
    upsert: async (args: Record<string, unknown>) => {
      calls.push({ op: "upsert", args });
      return { bullets: ["a"], createdAt: new Date("2026-12-07T20:00:00.000Z") };
    },
    findUnique: async (args: Record<string, unknown>) => {
      calls.push({ op: "findUnique", args });
      return null;
    },
    deleteMany: async (args: Record<string, unknown>) => {
      calls.push({ op: "deleteMany", args });
      return { count: removed };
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

const data = await import("./summaries-data");
const NOW = new Date("2026-12-07T15:30:00.000Z");

beforeEach(() => {
  calls = [];
  audits = [];
  removed = 2;
});

describe("summaries-data", () => {
  test("a write replaces the one row for that channel and day", async () => {
    await data.putSummary({ channelId: "C0123456789", day: "2026-12-07", bullets: ["a"] }, NOW);
    const call = calls[0];
    expect(call.op).toBe("upsert");
    expect(call.args.where).toEqual({ channelId_day: { channelId: "C0123456789", day: new Date("2026-12-07T00:00:00.000Z") } });
    expect(call.args.update).toMatchObject({ bullets: ["a"], createdAt: NOW });
  });

  test("a read answers the one row for that channel and day, or null", async () => {
    expect(await data.getSummary("C0123456789", "2026-12-07")).toBeNull();
  });

  test("the retention sweep deletes days at or before the 60-day cutoff", async () => {
    expect(await data.cleanupBotSummaries(NOW)).toBe(2);
    expect(calls[0].args.where).toEqual({ day: { lte: new Date("2026-10-08T00:00:00.000Z") } });
  });

  test("a delete writes one audit row naming the channel and the count, never the bullets", async () => {
    expect(await data.deleteSummaries("U9876543210", "C0123456789", null)).toBe(2);
    expect(calls[0].args.where).toEqual({ channelId: "C0123456789" });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ actorId: "slack:U9876543210", action: "bot.summary.delete", targetType: "slack_channel", targetId: "C0123456789" });
    expect(JSON.stringify(audits)).not.toContain("bullets");
  });
});
