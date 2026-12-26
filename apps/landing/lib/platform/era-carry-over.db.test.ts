// Era Points against the real database: a project approved in one Era and re-approved in the next counts only the minutes approved
// in the new Era (content/docs/eras.md: "nothing carries over"). Runs the review desk's real verdicts. Run with DATABASE_URL exported
// and --isolate (the session and next/cache module mocks are process-wide).
import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";
import { buildAuditNote } from "@/reviewer-dash/lib/auditNote";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `era-carry-${Date.now().toString(36)}`;

let viewer: Record<string, unknown> = {};
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const realSession = await import("./session");
mock.module("./session", () => ({ ...realSession, requireAccess: async () => viewer }));

const { db } = await import("./db");
const A = await import("./review-actions");
const { readCurrentEraPoints } = await import("./era-points-data");

const IDLE = { status: "idle" } as const;
const auditNote = buildAuditNote({
  "TECHNICAL FEATURES": "a concrete description of the features I checked",
  "DEFLATION REASON": "I lowered the hours because the commits were not descriptive",
  "AGE JUSTIFICATION": "Not applicable for this builder",
  NOTES: "Originality and technical depth were checked against the repo and demo",
});
const ERA_KEYS = ["LOADOUT_ERA_NAME", "LOADOUT_ERA_STARTED_AT", "LOADOUT_ERA_TARGET_POINTS"] as const;
const savedEra = Object.fromEntries(ERA_KEYS.map((key) => [key, process.env[key]]));
const people: string[] = [];

function setEra(name: string, startedAt: string): Record<string, string> {
  const env = { LOADOUT_ERA_NAME: name, LOADOUT_ERA_STARTED_AT: startedAt, LOADOUT_ERA_TARGET_POINTS: "1000" };
  Object.assign(process.env, env);
  return env;
}

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

function form(seq: number): FormData {
  const data = new FormData();
  data.set("ship", String(seq));
  data.set("verdict", "approve");
  data.set("note", "Approved after reviewing the repo and demo.");
  data.set("auditNote", auditNote);
  return data;
}

async function approveBothPasses(projectId: string, seq: number, reviewerId: string): Promise<void> {
  expect((await A.reviewVerdict(IDLE, form(seq))).status).toBe("saved");
  const now = new Date();
  await db().project.update({ where: { id: projectId }, data: { status: "second-pass", claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now } });
  expect((await A.reviewVerdict(IDLE, form(seq))).status).toBe("saved");
}

describe.skipIf(!HAS_DB)("Era Points across two Eras", () => {
  afterEach(() => {
    for (const key of ERA_KEYS) {
      if (savedEra[key] === undefined) delete process.env[key];
      else process.env[key] = savedEra[key];
    }
  });
  afterAll(async () => {
    if (!HAS_DB) return;
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().reviewPayout.deleteMany({ where: { reviewerId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("a project re-approved in a new Era counts only the minutes approved in that Era", async () => {
    const reviewerId = await person("reviewer");
    viewer = { id: reviewerId, displayName: "Reviewer", access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" } };
    const owner = await person("builder");
    const now = new Date();
    const project = await db().project.create({
      data: { ownerId: owner, title: `${RUN} project`, track: "Tools", status: "in-review", submittedAt: now, firstShippedAt: now, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now },
      select: { id: true, seq: true },
    });
    await db().journalEntry.create({ data: { projectId: project.id, authorId: owner, title: "Work", body: "Work on the project.", hours: 2, reviewAction: "approve-all", keptMinutes: 120 } });

    // Era 1: the first ship is approved with 2 hours.
    setEra("Era one", "2026-01-01");
    await approveBothPasses(project.id, project.seq, reviewerId);
    // That approval belongs to Era 1, which ended before Era 2 started today.
    const yesterday = new Date(Date.now() - 86_400_000);
    await db().project.update({ where: { id: project.id }, data: { statusChangedAt: yesterday } });

    // Era 2 starts today. The builder ships an update with 5 new hours, and it is approved.
    const era2 = setEra("Era two", new Date().toISOString().slice(0, 10));
    await db().journalEntry.create({ data: { projectId: project.id, authorId: owner, title: "More", body: "More work on the project.", hours: 5, reviewAction: "approve-all", keptMinutes: 300 } });
    const later = new Date();
    await db().project.update({ where: { id: project.id }, data: { status: "in-review", isUpdate: true, claimedBy: reviewerId, claimedAt: later, claimHeartbeatAt: later } });
    await approveBothPasses(project.id, project.seq, reviewerId);
    expect((await db().project.findUniqueOrThrow({ where: { id: project.id }, select: { approvedMinutes: true } })).approvedMinutes).toBe(420);

    // Era 2 counts the 5 hours approved in it, not the cumulative 7: Era 1's 2 hours do not carry over.
    const points = await readCurrentEraPoints(owner, era2);
    expect(points?.yours).toBe(5);

    // Starting the next update does not take those points back (ship-actions.ts moves the project to draft).
    await db().project.update({ where: { id: project.id }, data: { status: "draft", isUpdate: true, statusChangedAt: new Date() } });
    const updating = await readCurrentEraPoints(owner, era2);
    expect(updating?.yours).toBe(5);
    expect(updating?.latest.some((row) => row.id === project.id)).toBe(false);

    // A ban on the project still removes them.
    await db().project.update({ where: { id: project.id }, data: { status: "banned" } });
    expect((await readCurrentEraPoints(owner, era2))?.yours).toBe(0);
  });
});
