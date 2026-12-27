// The Airbridge preview against the real database. Run with DATABASE_URL exported and --isolate.
import { afterAll, describe, expect, test } from "bun:test";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const BASE = 900_000 + (Date.now() % 50_000);
const NUMBERS = [BASE, BASE + 1, BASE + 2];

const { db } = await import("./db");
const { airbridgePreview } = await import("./airbridge-preview");

describe.skipIf(!HAS_DB)("the Airbridge preview against the database", () => {
  afterAll(async () => {
    await db().airbridgePreviewCheck.deleteMany({ where: { projectNumber: { in: NUMBERS } } });
  });

  test("reports not connected, counts what is stored and lists never verified records first", async () => {
    const before = await airbridgePreview();
    const row = (projectNumber: number, day: number, verified: boolean) => ({
      recordId: `test-${projectNumber}`,
      projectNumber,
      unifiedId: `test-${projectNumber}`,
      program: "test",
      state: "test",
      attemptedAt: new Date(Date.UTC(2000, 0, day)),
      verifiedAt: verified ? new Date(Date.UTC(2000, 0, day)) : null,
    });
    await db().airbridgePreviewCheck.createMany({ data: [row(NUMBERS[0], 1, true), row(NUMBERS[1], 3, false), row(NUMBERS[2], 2, false)] });

    const view = await airbridgePreview();
    expect(view.connection).toMatchObject({ ok: false, live: false });
    expect(view.total).toBe(before.total + 3);
    expect(view.unverified).toBe(before.unverified + 2);
    expect(view.rows.map((entry) => entry.projectNumber).filter((number) => NUMBERS.includes(number))).toEqual([NUMBERS[2], NUMBERS[1], NUMBERS[0]]);
  });
});
