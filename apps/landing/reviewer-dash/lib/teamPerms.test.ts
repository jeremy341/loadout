import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realDatabase from "@/lib/platform/db";
import * as realPeopleData from "./sample/people-data";
import type { AdminAccess } from "./roles";

const testEnv: Record<string, string | undefined> = process.env;

const persistTeamRoleChange = mock(async (): Promise<unknown> => null);

mock.module("@/lib/platform/db", () => ({ ...realDatabase, databaseConfigured: () => true }));
mock.module("./sample/people-data", () => ({ ...realPeopleData, persistTeamRoleChange }));

const { peopleStore } = await import("./sample/people-data");
const { setTeamPerms } = await import("./teamPerms");

const owner = {
  session: { slackId: "owner", personId: "owner-id", name: "Owner" },
} as unknown as AdminAccess;

const originalReviewer = peopleStore.admins.get("tamsin");
const originalLog = peopleStore.log.slice();

async function inProduction(run: () => Promise<void>): Promise<void> {
  const oldNodeEnv = testEnv.NODE_ENV;
  const oldSampleFlag = process.env.LOADOUT_SAMPLE_STAFF;
  testEnv.NODE_ENV = "production";
  delete process.env.LOADOUT_SAMPLE_STAFF;
  try {
    await run();
  } finally {
    if (oldNodeEnv === undefined) delete testEnv.NODE_ENV;
    else testEnv.NODE_ENV = oldNodeEnv;
    if (oldSampleFlag === undefined) delete process.env.LOADOUT_SAMPLE_STAFF;
    else process.env.LOADOUT_SAMPLE_STAFF = oldSampleFlag;
  }
}

beforeEach(() => {
  persistTeamRoleChange.mockClear();
  if (originalReviewer) peopleStore.admins.set("tamsin", structuredClone(originalReviewer));
  peopleStore.log.splice(0, peopleStore.log.length, ...originalLog);
});

afterAll(() => mock.restore());

describe("team role writes", () => {
  test("a failed database write leaves the local roster and log unchanged", async () => {
    await inProduction(async () => {
      persistTeamRoleChange.mockImplementationOnce(async () => {
        throw new Error("database write failed");
      });
      const before = structuredClone(peopleStore.admins.get("tamsin"));
      const logBefore = peopleStore.log.slice();

      await expect(
        setTeamPerms(owner, {
          slackId: "tamsin",
          name: "Reviewer",
          permissions: [],
          label: "removed",
          reason: "Remove reviewer access.",
        }),
      ).rejects.toThrow("database write failed");

      expect(peopleStore.admins.get("tamsin")).toEqual(before);
      expect(peopleStore.log).toEqual(logBefore);
    });
  });

  test("a missing database target returns a failure without adding a sample row", async () => {
    await inProduction(async () => {
      persistTeamRoleChange.mockImplementationOnce(async () => null);

      await expect(
        setTeamPerms(owner, {
          slackId: "missing-target",
          name: "Missing target",
          permissions: ["reviewer"],
          label: "added",
        }),
      ).rejects.toThrow(/target/i);

      expect(peopleStore.admins.has("missing-target")).toBe(false);
      expect(peopleStore.log).toEqual(originalLog);
    });
  });
});
