import { describe, expect, test } from "bun:test";
import { turnedNineteenSinceShipping } from "./db";

describe("turnedNineteenSinceShipping", () => {
  const now = new Date("2026-12-15T00:00:00.000Z");

  test("does not treat a ship before age 13 as age-eligible", () => {
    expect(turnedNineteenSinceShipping("2007-12-01", new Date("2020-11-01T00:00:00.000Z"), now)).toBe(false);
  });

  test("flags age 13 through 18 at shipping when the builder is 19 at review", () => {
    expect(turnedNineteenSinceShipping("2007-12-01", new Date("2020-12-01T00:00:00.000Z"), now)).toBe(true);
    expect(turnedNineteenSinceShipping("2008-12-01", new Date("2026-11-01T00:00:00.000Z"), now)).toBe(false);
  });
});
