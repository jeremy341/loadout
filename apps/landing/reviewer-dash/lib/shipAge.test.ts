import { describe, expect, test } from "bun:test";
import { turnedNineteenSinceShipping } from "./db";
import { ageShipDate } from "./shipAge";

describe("ageShipDate", () => {
  // Born so that they were 18 at the first ship and 19 at the re-ship: the desk must still ask for the age justification.
  test("a re-ship after the builder turned 19 still counts from the first ship", () => {
    const project = { first_shipped_at: "2024-01-10T00:00:00.000Z", shipped_at: "2024-09-10T00:00:00.000Z" };
    expect(turnedNineteenSinceShipping("2005-03-01", ageShipDate(project))).toBe(true);
    expect(turnedNineteenSinceShipping("2005-03-01", project.shipped_at)).toBe(false);
  });

  test("falls back to shipped_at, then to nothing", () => {
    expect(ageShipDate({ shipped_at: "2024-09-10T00:00:00.000Z" })).toBe("2024-09-10T00:00:00.000Z");
    expect(ageShipDate({})).toBeNull();
  });
});
