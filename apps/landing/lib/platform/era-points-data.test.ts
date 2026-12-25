import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";

type ProjectRow = {
  id: string;
  ownerId: string;
  title: string;
  track: string | null;
  approvedMinutes: number;
  statusChangedAt: Date | null;
  status: string;
  owner: { handle: string | null; bannedAt: Date | null };
};

let rows: ProjectRow[] = [];
const findMany = mock(async (query: unknown): Promise<ProjectRow[]> => { void query; return rows; });
mock.module("./db", () => ({ db: () => ({ project: { findMany } }) }));
afterAll(() => mock.restore());

const { eraConfigFromEnvironment, readCurrentEraPoints } = await import("./era-points-data");

const configured = {
  LOADOUT_ERA_NAME: "Build Window",
  LOADOUT_ERA_STARTED_AT: "2026-12-01",
  LOADOUT_ERA_TARGET_POINTS: "4",
};

beforeEach(() => {
  rows = [];
  findMany.mockClear();
});

describe("Era configuration", () => {
  test("unset configuration means there is no live Era", () => {
    expect(eraConfigFromEnvironment({})).toBeNull();
  });

  test("partial or invalid configuration does not create a live Era", () => {
    expect(eraConfigFromEnvironment({ ...configured, LOADOUT_ERA_TARGET_POINTS: undefined })).toBeNull();
    expect(eraConfigFromEnvironment({ ...configured, LOADOUT_ERA_STARTED_AT: "2026-02-31" })).toBeNull();
    expect(eraConfigFromEnvironment({ ...configured, LOADOUT_ERA_STARTED_AT: "2026-99-99" })).toBeNull();
    expect(eraConfigFromEnvironment({ ...configured, LOADOUT_ERA_TARGET_POINTS: "0" })).toBeNull();
  });

  test("a complete environment configuration has a provisional target", () => {
    expect(eraConfigFromEnvironment(configured)).toEqual({
      name: "Build Window",
      startedAt: new Date("2026-12-01T00:00:00.000Z"),
      targetPoints: 4,
      targetIsProvisional: true,
    });
  });
});

describe("current Era points reader", () => {
  test("does not query project rows when no Era is configured", async () => {
    expect(await readCurrentEraPoints(null, {})).toBeNull();
    expect(findMany).not.toHaveBeenCalled();
  });

  test("uses final approved project hours, approval time, tracks, and owner ban state", async () => {
    rows = [
      { id: "p-latest", ownerId: "person-2", title: "Board logger", track: "Hardware", approvedMinutes: 90, status: "approved", statusChangedAt: new Date("2026-12-04T00:00:00.000Z"), owner: { handle: "wren", bannedAt: null } },
      { id: "p-banned", ownerId: "person-3", title: "Banned project", track: "Systems", approvedMinutes: 60, status: "approved", statusChangedAt: new Date("2026-12-03T00:00:00.000Z"), owner: { handle: "hidden", bannedAt: new Date("2026-12-05T00:00:00.000Z") } },
      { id: "p-mine", ownerId: "viewer", title: "Build tool", track: "Tools", approvedMinutes: 180, status: "approved", statusChangedAt: new Date("2026-12-02T00:00:00.000Z"), owner: { handle: "builder", bannedAt: null } },
      { id: "p-before", ownerId: "viewer", title: "Older project", track: "Tools", approvedMinutes: 300, status: "approved", statusChangedAt: new Date("2026-11-30T00:00:00.000Z"), owner: { handle: "builder", bannedAt: null } },
    ];

    const result = await readCurrentEraPoints("viewer", configured);

    expect(findMany.mock.calls[0]?.[0]).toMatchObject({
      where: {
        approvedMinutes: { gt: 0 },
        OR: [
          { status: "approved", statusChangedAt: { gte: new Date("2026-12-01T00:00:00.000Z") } },
          { status: { notIn: ["approved", "banned"] }, eraBaseStartedAt: new Date("2026-12-01T00:00:00.000Z") },
        ],
      },
    });
    expect(result).toMatchObject({
      era: { name: "Build Window", targetPoints: 4, targetIsProvisional: true },
      calculation: {
        totalPoints: 4.5,
        trackBreakdown: { Tools: 3, Hardware: 1.5 },
        progress: { current: 4.5, target: 4, percent: 100, remaining: 0 },
        readyToAdvance: true,
      },
      yours: 3,
      latest: [
        { id: "p-latest", title: "Board logger", handle: "wren", points: 1.5 },
        { id: "p-mine", title: "Build tool", handle: "builder", points: 3 },
      ],
    });
  });

  test("reviewer reads return the shared result without a personal contribution", async () => {
    rows = [
      { id: "p-one", ownerId: "person-2", title: "Project", track: "Compute", approvedMinutes: 60, status: "approved", statusChangedAt: new Date("2026-12-02T00:00:00.000Z"), owner: { handle: null, bannedAt: null } },
    ];

    const result = await readCurrentEraPoints(null, configured);

    expect(result?.calculation.totalPoints).toBe(1);
    expect(result?.yours).toBe(0);
  });
});
