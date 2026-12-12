import { afterAll, describe, expect, mock, test } from "bun:test";

const testEnv: Record<string, string | undefined> = process.env;

const queriedPeople: string[] = [];
const ownTrackProjects = mock(async (personId: string) => {
  queriedPeople.push(personId);
  return [];
});

const realQueries = await import("./api-v1/queries-data");
const realProfile = await import("./profile-data");
mock.module("./api-v1/queries-data", () => ({ ...realQueries, ownTrackProjects }));
mock.module("./profile-data", () => ({ ...realProfile, getOwnProfile: async () => ({ id: "person-1", handle: "builder", bio: null, joinedAt: new Date(0), avatar: null }) }));
afterAll(() => mock.restore());

const { approvedTrackHoursForPerson, trackProgressForPerson } = await import("./progress-data");

function inProduction<T>(run: () => Promise<T>): Promise<T> {
  const previous = testEnv.NODE_ENV;
  testEnv.NODE_ENV = "production";
  return run().finally(() => {
    if (previous === undefined) delete testEnv.NODE_ENV;
    else testEnv.NODE_ENV = previous;
  });
}

describe("participant progress data", () => {
  test("production profile and track data has no fixture values when approved time is empty", async () => {
    const progress = await inProduction(() => trackProgressForPerson("person-1"));

    expect(queriedPeople.at(-1)).toBe("person-1");
    expect(progress.map(({ level, approved, pending, xp }) => [level, approved, pending, xp])).toEqual(
      Array.from({ length: 4 }, () => [0, 0, 0, 0]),
    );
  });

  test("production shop progress has no fixture discounts when approved time is empty", async () => {
    const hours = await inProduction(() => approvedTrackHoursForPerson("person-2"));

    expect(queriedPeople.at(-1)).toBe("person-2");
    expect(hours).toEqual({ Tools: 0, Systems: 0, Compute: 0, Hardware: 0 });
  });
});
