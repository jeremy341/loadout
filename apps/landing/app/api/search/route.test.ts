import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realApiGuard from "@/reviewer-dash/lib/apiGuard";
import * as realGuard from "@/reviewer-dash/lib/guard";
import * as realSampleIndex from "@/reviewer-dash/lib/sample/index";
import * as realPeopleLive from "@/reviewer-dash/lib/sample/people-live";
import type { AdminAccess } from "@/reviewer-dash/lib/roles";
import type { ProjectRow, UserRow } from "@/reviewer-dash/lib/db";

const testEnv: Record<string, string | undefined> = process.env;

const access: AdminAccess = {
  session: { slackId: "staff", personId: "staff-id", name: "Staff" },
  isOwner: true,
  isReviewer: true,
  isHelper: false,
  isFulfiller: false,
  isModerator: false,
  isFulfilmentLead: false,
  canSecondPass: false,
  canEditSubmission: false,
  canFraudReview: false,
  canOpenFullQueue: false,
  reviewQueues: "software",
};
const livePeople = [{ id: "person-live", display_name: "Live Person", slack_id: "live-handle" }] as UserRow[];
const liveProjects = new Map<string, ProjectRow[]>([["person-live", [{ id: 42, name: "Live Project", kind: "software", status: "shipped" } as ProjectRow]]]);
const samplePeople = [{ id: "u-sample", display_name: "Live Sample Person", slack_id: "sample-handle" }] as UserRow[];
const sampleProjects = [{ id: 4, name: "Live Sample Project", kind: "software", status: "shipped" } as ProjectRow];

mock.module("@/reviewer-dash/lib/apiGuard", () => ({
  ...realApiGuard,
  reviewApi: (_name: string, _requirement: unknown, handler: (access: AdminAccess, request: Request) => Promise<Response>) =>
    (request: Request) => handler(access, request),
}));
mock.module("@/reviewer-dash/lib/guard", () => ({
  ...realGuard,
  can: (viewer: AdminAccess, requirement: string) => requirement === "owner" ? viewer.isOwner : requirement === "reviewer" ? viewer.isReviewer : false,
}));
mock.module("@/reviewer-dash/lib/sample/index", () => ({
  ...realSampleIndex,
  USERS: () => samplePeople,
  PROJECTS: sampleProjects,
}));
mock.module("@/reviewer-dash/lib/sample/people-live", () => ({
  ...realPeopleLive,
  listLiveAccounts: async () => livePeople,
  searchShipsByOwner: async () => liveProjects,
}));

afterAll(() => {
  mock.module("@/reviewer-dash/lib/apiGuard", () => realApiGuard);
  mock.module("@/reviewer-dash/lib/guard", () => realGuard);
  mock.module("@/reviewer-dash/lib/sample/index", () => realSampleIndex);
  mock.module("@/reviewer-dash/lib/sample/people-live", () => realPeopleLive);
  mock.restore();
  restoreEnv("NODE_ENV", savedNodeEnv);
});
const savedNodeEnv = testEnv.NODE_ENV;
const restoreEnv = (key: string, value: string | undefined) => value === undefined ? delete process.env[key] : (process.env[key] = value);

const { GET } = await import("./route");

describe("GET /api/search", () => {
  beforeEach(() => { testEnv.NODE_ENV = "production"; });

  test("returns live records and never adds fixture people or projects", async () => {
    const response = await GET(new Request("https://review.loadout.test/api/search?q=live"), undefined);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      orders: [],
      players: [{ id: "person-live", label: "Live Person", sub: "live-handle · 1 in review" }],
      projects: [{ id: 42, label: "Live Project", sub: "#42 · Awaiting review", href: "/review/42" }],
    });
  });

  test("leaves out a ship reserved for another reviewer, unless the viewer may open the full queue", async () => {
    const now = new Date().toISOString();
    const old = new Date(Date.now() - 4 * 86_400_000).toISOString();
    const reservedFor = (id: number, assignee: string, at: string) =>
      ({ id, name: `Live ${id}`, kind: "software", status: "shipped", assigned_reviewer_slack_id: assignee, assigned_at: at, shipped_at: at }) as ProjectRow;
    liveProjects.set("person-live", [reservedFor(50, "someone-else", now), reservedFor(51, "staff", now), reservedFor(52, "someone-else", old)]);
    const ids = async () => {
      const response = await GET(new Request("https://review.loadout.test/api/search?q=live"), undefined);
      return ((await response.json()) as { projects: { id: number }[] }).projects.map((project) => project.id);
    };
    expect(await ids()).toEqual([51, 52]);
    access.canOpenFullQueue = true;
    expect(await ids()).toEqual([50, 51, 52]);
    access.canOpenFullQueue = false;
    liveProjects.set("person-live", [{ id: 42, name: "Live Project", kind: "software", status: "shipped" } as ProjectRow]);
  });

  test("still filters live projects through the viewer's queue and evidence access", async () => {
    liveProjects.set("person-live", [
      { id: 42, name: "Live Project", kind: "software", status: "shipped" } as ProjectRow,
      { id: 43, name: "Live Hidden Hardware Project", kind: "hardware", status: "shipped" } as ProjectRow,
      { id: 44, name: "Live Hidden Second Pass", kind: "software", status: "second_review" } as ProjectRow,
    ]);
    const response = await GET(new Request("https://review.loadout.test/api/search?q=live"), undefined);
    const body = await response.json() as { projects: { id: number }[] };
    expect(body.projects.map((project) => project.id)).toEqual([42]);
    liveProjects.set("person-live", [{ id: 42, name: "Live Project", kind: "software", status: "shipped" } as ProjectRow]);
  });
});
