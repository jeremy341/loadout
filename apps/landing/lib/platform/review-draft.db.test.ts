// A real ship's unsent notes follow the reviewer who holds the claim, and only for the stage they were written on.
import { afterAll, describe, expect, mock, test } from "bun:test";

let viewer = { id: "", access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both" as const } };
const realSession = { ...(await import("./session")) };
mock.module("./session", () => ({ ...realSession, requireAccess: async () => viewer }));

const { db } = await import("./db");
const { cleanDraft, draftForShip, saveDraftForShip, DRAFT_LIMIT } = await import("./review-draft");

const RUN = `draft-${Date.now()}`;
const people: string[] = [];
const person = async (name: string) => {
  const row = await db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: name }, select: { id: true } });
  people.push(row.id);
  return row.id;
};

test("a draft keeps only flat text and numbers within the limit", () => {
  expect(cleanDraft({ hours: 3, note: "Good", bad: { a: 1 }, list: [1] })).toEqual({ hours: 3, note: "Good" });
  expect(cleanDraft({ note: "x".repeat(DRAFT_LIMIT) })).toBeNull();
  expect(cleanDraft("text")).toBeNull();
});

describe.skipIf(!process.env.DATABASE_URL)("saved drafts", () => {
  afterAll(async () => {
    await db().project.deleteMany({ where: { ownerId: { in: people } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("only the claim holder writes, and the second pass does not see the first pass's draft", async () => {
    const owner = await person("builder");
    const reviewer = await person("reviewer");
    const other = await person("other");
    const now = new Date();
    const ship = await db().project.create({
      data: { ownerId: owner, title: RUN.slice(0, 60), track: "Tools", status: "in-review", submittedAt: now, firstShippedAt: now, claimedBy: reviewer, claimedAt: now, claimHeartbeatAt: now },
      select: { id: true, seq: true },
    });
    viewer = { ...viewer, id: other };
    await expect(saveDraftForShip(ship.seq, { note: "Not mine" })).rejects.toThrow();
    viewer = { ...viewer, id: reviewer };
    await saveDraftForShip(ship.seq, { note: "Half done", hours: 4 });
    expect(await draftForShip(ship.seq)).toMatchObject({ draft: { note: "Half done", hours: 4 }, by: "reviewer" });
    await db().project.update({ where: { id: ship.id }, data: { status: "second-pass" } });
    expect(await draftForShip(ship.seq)).toBeUndefined();
  });
});
