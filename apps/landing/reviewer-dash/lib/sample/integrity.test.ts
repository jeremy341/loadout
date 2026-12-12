import { afterAll, describe, expect, test } from "bun:test";
import { listIntegrityFlags } from "./integrity";

const testEnv: Record<string, string | undefined> = process.env;

const savedNodeEnv = testEnv.NODE_ENV;
afterAll(() => savedNodeEnv === undefined ? delete testEnv.NODE_ENV : (testEnv.NODE_ENV = savedNodeEnv));

describe("sample integrity flags", () => {
  test("production default returns no fixture flags", () => {
    testEnv.NODE_ENV = "production";
    expect(listIntegrityFlags()).toEqual([]);
  });

  test("non-production preview keeps its sample flags", () => {
    testEnv.NODE_ENV = "development";
    expect(listIntegrityFlags().length).toBeGreaterThan(0);
  });
});
