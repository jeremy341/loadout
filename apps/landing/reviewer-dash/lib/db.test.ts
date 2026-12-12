import { afterAll, beforeAll, describe, expect, setSystemTime, test } from "bun:test";
import { turnedNineteenSinceShipping } from "./db";

// This version reads today's date itself rather than taking a clock, so the test sets the clock.
describe("turnedNineteenSinceShipping", () => {
  beforeAll(() => setSystemTime(new Date("2026-12-15T00:00:00.000Z")));
  afterAll(() => setSystemTime());

  test("does not treat a ship before age 13 as age-eligible", () => {
    expect(turnedNineteenSinceShipping("2007-12-01", "2020-11-01T00:00:00.000Z")).toBe(false);
  });

  test("flags age 13 through 18 at shipping when the builder is 19 at review", () => {
    expect(turnedNineteenSinceShipping("2007-12-01", "2020-12-01T00:00:00.000Z")).toBe(true);
    expect(turnedNineteenSinceShipping("2008-12-01", "2026-11-01T00:00:00.000Z")).toBe(false);
  });
});
