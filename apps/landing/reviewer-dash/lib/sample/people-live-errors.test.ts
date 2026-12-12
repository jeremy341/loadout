import { afterAll, expect, mock, test } from "bun:test";
import * as realDatabase from "@/lib/platform/db";
import * as realReviewData from "../real";

const real = { database: { ...realDatabase }, reviewData: { ...realReviewData } };

mock.module("@/lib/platform/db", () => ({
  ...real.database,
  databaseConfigured: () => true,
  db: () => { throw new Error("database read failed"); },
}));
mock.module("../real", () => ({
  ...real.reviewData,
  loadReal: async () => { throw new Error("ship read failed"); },
}));

const data = await import("./people-live");

afterAll(() => {
  mock.module("@/lib/platform/db", () => real.database);
  mock.module("../real", () => real.reviewData);
  mock.restore();
});

test("live account lookup surfaces database failure instead of returning not found", async () => {
  await expect(data.liveAccount("u-test-builder")).rejects.toThrow("database read failed");
});

test("live account lists surface database failure instead of returning empty", async () => {
  await expect(data.listLiveAccounts("")).rejects.toThrow("database read failed");
});

test("live project counts surface desk failures instead of returning zeroes", async () => {
  await expect(data.liveProjectsByOwner()).rejects.toThrow("ship read failed");
});
