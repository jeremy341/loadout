import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import * as realDb from "./db";

// shopOrderingOn is the gate every order page and action asks. It must read the FeatureFlag row the owner's Flags page writes, treat
// no row as closed, and treat a failed read as closed (and say so in the log).
let row: { enabled: boolean } | null = null;
let fail = false;
let reads = 0;
mock.module("./db", () => ({
  ...realDb,
  db: () => ({
    featureFlag: {
      findUnique: async ({ where }: { where: { name: string } }) => {
        reads++;
        if (fail) throw new Error("database down");
        return where.name === "shop-ordering" ? row : null;
      },
    },
  }),
}));

const { shopOrderingOn, SHOP_ORDERING_FLAG } = await import("./shop-ordering");
const { forgetFlag, isKnownFlag } = await import("./flags");

afterAll(() => {
  mock.module("./db", () => realDb);
  mock.restore();
});

beforeEach(() => {
  row = null;
  fail = false;
  reads = 0;
  forgetFlag("shop-ordering");
});

describe("shopOrderingOn", () => {
  test("the gate reads a flag the owner's page can switch", () => {
    expect(SHOP_ORDERING_FLAG).toBe("shop-ordering");
    expect(isKnownFlag(SHOP_ORDERING_FLAG)).toBe(true);
  });

  test("no row is closed, and the default has not changed", async () => {
    expect(await shopOrderingOn()).toBe(false);
  });

  test("an enabled row is open and a disabled row is closed", async () => {
    row = { enabled: true };
    expect(await shopOrderingOn()).toBe(true);
    forgetFlag("shop-ordering");
    row = { enabled: false };
    expect(await shopOrderingOn()).toBe(false);
  });

  test("forgetting the flag after a switch shows the new state at once", async () => {
    row = { enabled: false };
    expect(await shopOrderingOn()).toBe(false);
    row = { enabled: true };
    forgetFlag("shop-ordering");
    expect(await shopOrderingOn()).toBe(true);
    expect(reads).toBe(2);
  });

  test("a failed read is closed, is logged, and is not remembered", async () => {
    const log = spyOn(console, "error").mockImplementation(() => {});
    fail = true;
    expect(await shopOrderingOn()).toBe(false);
    expect(log).toHaveBeenCalled();
    fail = false;
    row = { enabled: true };
    expect(await shopOrderingOn()).toBe(true);
    log.mockRestore();
  });
});
