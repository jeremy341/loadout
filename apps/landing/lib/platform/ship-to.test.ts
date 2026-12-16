import { describe, expect, test } from "bun:test";
import { openShipTo, sealShipTo, shipToLines, type ShipTo } from "./ship-to";

// Test keys only: 32 bytes in hex, never used anywhere else.
const KEY = { LOADOUT_PII_KEY: "11".repeat(32) };
const OTHER_KEY = { LOADOUT_PII_KEY: "22".repeat(32) };
const address: ShipTo = { name: "Sam Lee", line1: "2 New Street", line2: "Flat 3", city: "York", region: "North Yorkshire", postcode: "YO1 7HH", country: "GB" };

describe("the sealed address", () => {
  test("seals and opens with the same key, and the sealed text does not show the address", () => {
    const sealed = sealShipTo(address, KEY);
    expect(sealed).not.toBeNull();
    expect(sealed).not.toContain("York");
    expect(sealed).not.toContain("Sam");
    expect(openShipTo(sealed, KEY)).toEqual(address);
  });

  test("stores nothing when there is no address or no key", () => {
    expect(sealShipTo(null, KEY)).toBeNull();
    expect(sealShipTo(address, {})).toBeNull();
    expect(sealShipTo(address, { LOADOUT_PII_KEY: "too short" })).toBeNull();
  });

  test("opens to nothing, without throwing, for a missing value, a wrong key or a damaged value", () => {
    const sealed = sealShipTo(address, KEY);
    expect(openShipTo(null, KEY)).toBeNull();
    expect(openShipTo("", KEY)).toBeNull();
    expect(openShipTo(sealed, OTHER_KEY)).toBeNull();
    expect(openShipTo(sealed, {})).toBeNull();
    const middle = Math.floor(sealed!.length / 2);
    const damaged = `${sealed!.slice(0, middle)}${sealed![middle] === "A" ? "B" : "A"}${sealed!.slice(middle + 1)}`;
    expect(openShipTo(damaged, KEY)).toBeNull();
    expect(openShipTo("not sealed at all", KEY)).toBeNull();
  });

  test("opens during a key rotation with the previous key", () => {
    const sealed = sealShipTo(address, KEY);
    expect(openShipTo(sealed, { LOADOUT_PII_KEY: OTHER_KEY.LOADOUT_PII_KEY, LOADOUT_PII_PREVIOUS_KEY: KEY.LOADOUT_PII_KEY })).toEqual(address);
  });
});

describe("label lines", () => {
  test("prints the address in mailing order without empty lines", () => {
    expect(shipToLines(address)).toEqual(["Sam Lee", "2 New Street", "Flat 3", "York, North Yorkshire, YO1 7HH", "GB"]);
    expect(shipToLines({ ...address, line2: null, region: null, postcode: null })).toEqual(["Sam Lee", "2 New Street", "York", "GB"]);
  });
});
