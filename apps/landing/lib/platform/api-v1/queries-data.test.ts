import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realDb from "../db";

const seen: Array<Record<string, unknown>> = [];
const findMany = mock(async (args: Record<string, unknown>) => {
  seen.push(args);
  return [];
});
mock.module("../db", () => ({ ...realDb, db: () => ({ person: { findMany }, project: { findMany } }) as never }));
afterAll(() => {
  mock.module("../db", () => realDb);
  mock.restore();
});

const { publicBuilders, publicProjects } = await import("./queries-data");

type Where = { where: Record<string, unknown> };

describe("search terms are matched literally", () => {
  test("publicBuilders escapes % and _ in the handle search", async () => {
    seen.length = 0;
    await publicBuilders("viewer", "a_b%", null, 10);
    const handle = (seen[0] as Where).where.handle as { contains: string };
    expect(handle.contains).toBe("a\\_b\\%");
  });

  test("publicProjects escapes the same way", async () => {
    seen.length = 0;
    await publicProjects("viewer", { q: "50%", track: null, ownerHandle: null }, null, 10);
    expect(JSON.stringify((seen[0] as Where).where)).toContain('"contains":"50\\\\%"');
  });
});
