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
    answers["ban.count"] = 2;
    const counts = await data.readDeskCounts(now);
    expect(counts.builders).toBe(5);
    expect(counts.activeBans).toBe(2);
    expect(where("ban", "count")).toEqual({ liftedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] });
    expect(where("violation", "count")).toEqual({ createdAt: { gte: new Date("2026-12-01T15:30:00.000Z") } });
    delete answers["person.count"];
    delete answers["ban.count"];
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

describe("readPublicTotals", () => {
  test("sums approved minutes into hours and reads Ore from the confirmed ledger", async () => {
    answers["project.aggregate"] = { _sum: { approvedMinutes: 135 } };
    answers["ledgerEntry.aggregate"] = { _sum: { amountOre: 220 } };
    answers["auditEvent.count"] = 9;
    const totals = await data.readPublicTotals();
    expect(totals).toMatchObject({ approvedHours: 2.3, oreEarned: 220, reviews: 9 });
    expect(where("ledgerEntry", "aggregate")).toEqual({ kind: "approved_hours", status: "confirmed" });
    expect(where("auditEvent", "count")).toEqual({ targetType: "project", action: "review.verdict" });
    for (const key of ["project.aggregate", "ledgerEntry.aggregate", "auditEvent.count"]) delete answers[key];
  });

  test("an empty database is zero hours and zero Ore", async () => {
    expect(await data.readPublicTotals()).toEqual({ builders: 0, approvedProjects: 0, inReview: 0, approvedHours: 0, oreEarned: 0, reviews: 0 });
  });
});

describe("readApprovedGallery", () => {
  test("maps approved projects with the owner's display name", async () => {
    answers["project.findMany"] = [{ seq: 100001, title: "Etch bot", description: null, approvedMinutes: 90, owner: { displayName: "Ada" } }];
    expect(await data.readApprovedGallery(12)).toEqual([{ id: 100001, name: "Etch bot", description: "", approvedHours: 1.5, owner: "Ada" }]);
    delete answers["project.findMany"];
  });
});

describe("readFulfillerCommitments", () => {
  test("lists the fulfiller's own commitments with the shipped time from the order events", async () => {
    answers["fulfillmentCommitment.findMany"] = [
      {
        id: "c1",
        committedAt: new Date("2026-12-02T00:00:00Z"),
        doneAt: null,
        order: {
          number: "LO-1042",
          status: "shipped",
          trackingNumber: "TRK1",
          person: { id: "buyer1", displayName: "Grace" },
          lines: [{ quantity: 2, item: { name: "Sticker pack" } }],
          events: [{ at: new Date("2026-12-03T00:00:00Z") }],
        },
      },
    ];
    calls.length = 0;
    const rows = await data.readFulfillerCommitments("fulfiller1");
    expect(where("fulfillmentCommitment", "findMany")).toEqual({ fulfillerId: "fulfiller1" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ orderNumber: "LO-1042", buyerId: "buyer1", items: "Sticker pack", quantity: 2, tracking: "TRK1" });
    expect(rows[0].shippedAt?.toISOString()).toBe("2026-12-03T00:00:00.000Z");
    delete answers["fulfillmentCommitment.findMany"];
  });
});
