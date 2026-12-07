import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realAudit from "../audit";
import * as realDb from "../db";

// In-memory stand-in for the Prisma client. It records the order of the lock, the count and the create, so the test proves the
// cap and the insert share one transaction and one lock.
let rows: Array<{ id: string; text: string; addedBy: string; createdAt: Date }> = [];
let calls: string[] = [];
let audits: Array<Record<string, unknown>> = [];
let nextId = 1;

const client = {
  $transaction: async (fn: (tx: typeof client) => Promise<unknown>) => fn(client),
  $executeRaw: (_strings: TemplateStringsArray, ...values: unknown[]) => {
    calls.push(`lock:${String(values[0])}`);
    return Promise.resolve(0);
  },
  botFact: {
    count: async () => {
      calls.push("count");
      return rows.length;
    },
    create: async ({ data }: { data: { text: string; addedBy: string } }) => {
      calls.push("create");
      const row = { id: `f${nextId++}`, text: data.text, addedBy: data.addedBy, createdAt: new Date("2026-12-07T10:00:00.000Z") };
      rows.push(row);
      return row;
    },
    findMany: async () => {
      calls.push("findMany");
      return [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    },
    deleteMany: async ({ where }: { where: { id: string } }) => {
      calls.push("deleteMany");
      const before = rows.length;
      rows = rows.filter((row) => row.id !== where.id);
      return { count: before - rows.length };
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

const { addFact, listFacts, removeFact } = await import("./facts-data");
const ADMIN = "U0123456789";

beforeEach(() => {
  rows = [];
  calls = [];
  audits = [];
  nextId = 1;
});

describe("addFact", () => {
  test("takes the global lock, counts, then creates, in that order", async () => {
    const out = await addFact(ADMIN, "Hack night is Friday");
    expect(out).toEqual({ ok: true, id: "f1" });
    expect(calls).toEqual(["lock:bot-facts", "count", "create"]);
  });

  test("refuses the 51st fact with facts_full and writes nothing", async () => {
    rows = Array.from({ length: 50 }, (_, i) => ({ id: `old${i}`, text: "x", addedBy: ADMIN, createdAt: new Date(0) }));
    const out = await addFact(ADMIN, "one more");
    expect(out).toEqual({ ok: false, code: "facts_full" });
    expect(calls).not.toContain("create");
    expect(audits).toEqual([]);
  });

  test("audits the id and never the text", async () => {
    await addFact(ADMIN, "Secret wording about the hack night");
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ action: "bot.fact.add", targetId: "f1", actorId: `slack:${ADMIN}` });
    expect(JSON.stringify(audits)).not.toContain("Secret wording");
  });
});

describe("removeFact", () => {
  test("a missing id answers not_found and writes no audit row", async () => {
    expect(await removeFact(ADMIN, "nope")).toEqual({ ok: false, code: "not_found" });
    expect(audits).toEqual([]);
  });

  test("removes the fact and audits its id", async () => {
    await addFact(ADMIN, "Hack night");
    expect(await removeFact(ADMIN, "f1")).toEqual({ ok: true });
    expect(rows).toEqual([]);
    expect(audits.at(-1)).toMatchObject({ action: "bot.fact.remove", targetId: "f1" });
  });
});

describe("listFacts", () => {
  test("answers the facts oldest first, with id, text and time only", async () => {
    rows = [
      { id: "b", text: "second", addedBy: ADMIN, createdAt: new Date("2026-12-02T00:00:00.000Z") },
      { id: "a", text: "first", addedBy: ADMIN, createdAt: new Date("2026-12-01T00:00:00.000Z") },
    ];
    expect(await listFacts()).toEqual([
      { id: "a", text: "first", createdAt: "2026-12-01T00:00:00.000Z" },
      { id: "b", text: "second", createdAt: "2026-12-02T00:00:00.000Z" },
    ]);
  });
});
