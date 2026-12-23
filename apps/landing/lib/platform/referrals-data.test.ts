import { afterAll, describe, expect, mock, test } from "bun:test";
import { Prisma } from "../generated/prisma/client";

const databaseFailure = new Error("database unavailable");
let createError: unknown = databaseFailure;

const realDb = await import("./db");
const fakeDb = {
  person: {
    findUnique: async () => ({ id: "referrer", bannedAt: null }),
  },
  referral: {
    findUnique: async () => null,
    create: async () => {
      throw createError;
    },
  },
};

mock.module("./db", () => ({ ...realDb, db: () => fakeDb as unknown as ReturnType<typeof realDb.db> }));

const { recordReferral } = await import("./referrals-data");

afterAll(() => mock.restore());

describe("recordReferral database errors", () => {
  test("does not report an unrelated database failure as an existing referral", async () => {
    createError = databaseFailure;
    await expect(recordReferral("referred-person", "builder")).rejects.toBe(databaseFailure);
  });

  test("reports a unique referred-person conflict as already referred", async () => {
    createError = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });
    await expect(recordReferral("duplicate-referred-person", "builder")).resolves.toEqual({
      ok: false,
      message: "This builder already has a referrer.",
    });
  });
});
