import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realDb from "./db";

type Call = { model: string; method: string; args: unknown };
const calls: Call[] = [];
const answers: Record<string, unknown> = {};

// A client that answers every read from `answers` ("model.method") and remembers the filter it was asked with.
const model = (name: string) =>
  new Proxy({}, { get: (_, method: string) => async (args?: unknown) => { calls.push({ model: name, method, args }); return answers[`${name}.${method}`] ?? (method === "findMany" ? [] : method === "aggregate" ? { _sum: {} } : 0); } });
const client = new Proxy({}, { get: (_, name: string) => model(name) });
mock.module("./db", () => ({ ...realDb, db: () => client as never }));
afterAll(() => {
  mock.module("./db", () => realDb);
  mock.restore();
});

const data = await import("./desk-summary-data");
const now = new Date("2026-12-08T15:30:00.000Z");
const where = (modelName: string, method: string, index = 0) => (calls.filter((call) => call.model === modelName && call.method === method)[index].args as { where?: Record<string, unknown> }).where;

describe("readDeskCounts", () => {
  test("an empty database gives zeros", async () => {
    const counts = await data.readDeskCounts(now);
    expect(Object.values(counts).every((value) => value === 0)).toBe(true);
  });

  test("counts real rows, with active bans excluding lifted and expired ones", async () => {
    calls.length = 0;
    answers["person.count"] = 5;
    answers["ban.findMany"] = [{ personId: "a" }, { personId: "b" }];
    const counts = await data.readDeskCounts(now);
    expect(counts.builders).toBe(5);
    expect(counts.activeBans).toBe(2);
    expect(where("ban", "findMany")).toEqual({ liftedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] });
    expect(where("violation", "count")).toEqual({ createdAt: { gte: new Date("2026-12-01T15:30:00.000Z") } });
    delete answers["person.count"];
    delete answers["ban.findMany"];
  });
});

describe("readDeskGrowth", () => {
  test("builds the series from creation dates and the count before the window", async () => {
    answers["person.count"] = 4;
    answers["person.findMany"] = [{ createdAt: new Date("2026-12-08T01:00:00Z") }];
    const growth = await data.readDeskGrowth(2, now);
    expect(growth.players).toEqual([
      { date: "2026-12-07", total: 4, added: 0 },
      { date: "2026-12-08", total: 5, added: 1 },
    ]);
    expect(growth.projects.every((point) => point.total === 0)).toBe(true);
    delete answers["person.count"];
    delete answers["person.findMany"];
  });
});
