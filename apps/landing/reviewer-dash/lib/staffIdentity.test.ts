// A real account (not one of the seeded test logins) must be the same person everywhere on the desk: the session, a ship's claim,
// hold and reservation, and the history. The database reads are stood in; everything between them and the pages is real.
import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realPlatformDb from "@/lib/platform/db";
import * as realReviewData from "@/lib/platform/review-data";
import type { DeskShip, ShipAudit } from "@/lib/platform/review-data";

const real = { db: { ...realPlatformDb }, reviewData: { ...realReviewData } };

// Two reviewers who share a display name, and a builder.
const PEOPLE = new Map([
  ["cm-jane-one", { displayName: "Jane Doe", email: "jane@example.org" }],
  ["cm-jane-two", { displayName: "Jane Doe", email: "other.jane@example.org" }],
  ["cm-builder", { displayName: "Sam Field", email: "sam@example.org" }],
]);

const NOW = new Date();
const ship = (seq: number, over: Partial<DeskShip> = {}): DeskShip =>
  ({
    id: `project-${seq}`,
    seq,
    title: `Ship ${seq}`,
    status: "submitted",
    track: "Tools",
    kind: "software",
    createdAt: NOW,
    submittedAt: NOW,
    firstShippedAt: NOW,
    reshippedAt: null,
    approvedMinutes: 0,
    isUpdate: false,
    aiUseCategories: [],
    owner: { id: "cm-builder", displayName: "Sam Field", birthday: null },
    journals: [],
    secondPassChecks: [],
    facts: { claimedBy: null, claimHeartbeatAt: null, claimedAt: null },
    ...over,
  }) as unknown as DeskShip;

const SHIPS = [
  ship(100_001, { facts: { claimedBy: "cm-jane-one", claimHeartbeatAt: NOW, claimedAt: NOW } as DeskShip["facts"] }),
  ship(100_002, { heldBy: "cm-jane-one", heldAt: NOW, holdReason: "Checking." }),
  // Sent in again after her changes: reserved for her.
  ship(100_003, { assignedTo: "cm-jane-one", reshippedAt: NOW, resubmitCount: 1 }),
];
const AUDITS: ShipAudit[] = [
  { id: "a1", projectId: "project-100004", actorId: "cm-jane-one", action: "review.verdict", reason: "Good.", after: { verdict: "approved", approvedMinutes: 60 }, createdAt: NOW },
  { id: "a2", projectId: "project-100004", actorId: "cm-jane-two", action: "review.verdict", reason: "Fix it.", after: { verdict: "needs_changes" }, createdAt: NOW },
];

let database = false;
const findPeople = async () => [...PEOPLE].map(([id, person]) => ({ id, slackId: id === "cm-builder" ? "U0BUILDER1" : null, displayName: person.displayName }));
mock.module("@/lib/platform/db", () => ({ ...realPlatformDb, databaseConfigured: () => database, db: () => ({ person: { findMany: findPeople } }) }));
mock.module("@/lib/platform/review-data", () => ({
  ...realReviewData,
  listDeskShips: async () => SHIPS,
  listDeskPeople: async (ids: readonly string[]) => new Map([...PEOPLE].filter(([id]) => ids.includes(id))),
  listShipAudits: async () => AUDITS,
  listAuditProjects: async () => new Map([["project-100004", { seq: 100_004, title: "Old ship", status: "approved", ownerId: "cm-builder" }]]),
}));

afterAll(() => {
  mock.module("@/lib/platform/db", () => real.db);
  mock.module("@/lib/platform/review-data", () => real.reviewData);
  mock.restore();
});

const { sessionFor } = await import("./session");
const { loadReal } = await import("./real");
const desk = await import("./db");
const { activeReviewClaim } = await import("./reviewClaimState");
const { lockedForViewer } = await import("./reviewAssignment");
const { canSetHold, slackIdFromActorName } = await import("./reviewAccess");
const { staffName } = await import("./staffName");
const { slackIdFromLabel } = await import("./reviewStats");
const { slackHandles } = await import("./slack");

const session = (id: string) => {
  const person = PEOPLE.get(id)!;
  return sessionFor({ id, ...person, access: null });
};
const jane = session("cm-jane-one");
const namesake = session("cm-jane-two");
const row = async (seq: number) => (await loadReal()).projects.find((p) => p.id === seq)!;

describe("a real reviewer's own claim, reservation and hold", () => {
  test("the claim is theirs, not another reviewer's", async () => {
    expect(activeReviewClaim(await row(100_001), Date.now(), desk.REVIEW_LOCK_MS)).toBe(jane.slackId);
    const mine = await desk.listShippedProjects(jane.slackId, undefined, { includeClaimed: true });
    expect(mine.find((p) => p.id === 100_001)?.claimedBy).toBeUndefined();
    const theirs = await desk.listShippedProjects(namesake.slackId, undefined, { includeClaimed: true });
    expect(theirs.find((p) => p.id === 100_001)?.claimedBy).toBe(jane.slackId);
  });

  test("a reserved reship is open to them and locked to their namesake", async () => {
    const reserved = await row(100_003);
    expect(lockedForViewer(reserved, jane.slackId, false, Date.now())).toBe(false);
    expect(lockedForViewer(reserved, namesake.slackId, false, Date.now())).toBe(true);
  });

  test("the hold reads by name and only they, or an owner, may change it", async () => {
    const held = await row(100_002);
    expect(staffName(held.hold_by)).toBe("Jane Doe");
    const holder = slackIdFromActorName(held.hold_by);
    expect(canSetHold({ held: true, holderSlackId: holder }, { isOwner: false, session: jane })).toBe(true);
    expect(canSetHold({ held: true, holderSlackId: holder }, { isOwner: false, session: namesake })).toBe(false);
  });

  test("a builder's own ship is marked theirs", async () => {
    const rows = await desk.listShippedProjects(session("cm-builder").slackId, undefined, { includeClaimed: true });
    expect(rows.find((p) => p.id === 100_001)?.own).toBe(true);
  });
});

describe("a real reviewer's history", () => {
  test("is found by their session id and shows their name", async () => {
    const mine = await desk.listReviewAudits(5, jane.slackId);
    expect(mine.filter((a) => a.project_id === 100_004)).toHaveLength(1);
    expect(staffName(mine[0].reviewer)).toBe("Jane Doe");
    expect(mine[0].player_name).toBe("Sam Field");
  });

  test("two reviewers who share a name stay two reviewers", async () => {
    const rows = (await desk.listReviewAudits(Number.MAX_SAFE_INTEGER)).filter((a) => a.project_id === 100_004);
    expect(rows.map((a) => slackIdFromLabel(a.reviewer)).sort()).toEqual([jane.slackId, namesake.slackId]);
    expect(new Set(rows.map((a) => staffName(a.reviewer)))).toEqual(new Set(["Jane Doe"]));
  });
});

test("person ids and Slack ids are shown as names, and anything else as itself", async () => {
  database = true;
  try {
    const names = await slackHandles(["cm-jane-one", "U0BUILDER1", "tamsin", null]);
    expect(Object.fromEntries(names)).toEqual({ "cm-jane-one": "Jane Doe", U0BUILDER1: "Sam Field", tamsin: "tamsin" });
  } finally {
    database = false;
  }
});
