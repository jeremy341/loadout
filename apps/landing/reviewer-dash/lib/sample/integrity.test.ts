import { afterAll, describe, expect, test } from "bun:test";
import { listIntegrityFlags } from "./integrity";

const savedNodeEnv = process.env.NODE_ENV;
afterAll(() => savedNodeEnv === undefined ? delete process.env.NODE_ENV : (process.env.NODE_ENV = savedNodeEnv));

describe("sample integrity flags", () => {
  test("production default returns no fixture flags", () => {
    process.env.NODE_ENV = "production";
    expect(listIntegrityFlags()).toEqual([]);
  });

  test("non-production preview keeps its sample flags", () => {
    process.env.NODE_ENV = "development";
    expect(listIntegrityFlags().length).toBeGreaterThan(0);
  });
});
