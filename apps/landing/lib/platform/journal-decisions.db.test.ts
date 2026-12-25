// How long a reviewer's journal decision lasts, against a real database: through a released and retaken claim, and no further than
// the builder's next ship or a send back. The session, the eligibility gate, the README read and Next's cache are stood in.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { db } from "./db";

const realSession = await import("./session");
const realEligibility = await import("./eligibility-gate");
const realReadme = await import("./readme-source");
const realCache = await import("next/cache");
const RUN = `journal-keep-${Date.now().toString(36)}`;
const README = Array.from({ length: 120 }, (_, n) => `word${n}`).join(" ");
const BODY = "A journal entry with enough written text for one hour of logged work, describing what was built and why it mattered. ".repeat(2);
const DESCRIPTION = "A project description that is long enough for the ship check to accept it as written.";

const ids = { builder: "", reviewer: "" };
mock.module("next/cache", () => ({ ...realCache, revalidatePath: () => {} }));
mock.module("./session", () => ({
  ...realSession,
  requireWritableViewer: async () => ({ id: ids.builder }),
  requireViewer: async () => ({ id: ids.builder }),
  requireAccess: async () => ({ id: ids.reviewer, displayName: "Reviewer", access: { isOwner: true, isReviewer: true, canSecondPass: true, canEditSubmission: false, reviewQueues: "both" } }),
}));
mock.module("./eligibility-gate", () => ({ ...realEligibility, admissionRefusal: async () => null, eligibilityRefusal: async () => null }));
mock.module("./readme-source", () => ({ ...realReadme, fetchGithubReadme: async () => README }));

const review = await import("./review-actions");
const { submitShip } = await import("./ship-actions");

const IDLE = { status: "idle" } as const;
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

// A submitted-ready project whose one new entry was rejected last cycle, and one entry approved on an earlier ship.
async function project(status: "needs-changes" | "submitted") {
  const row = await db().project.create({
    data: { ownerId: ids.builder, title: `${RUN} ${status}`, description: DESCRIPTION, track: "Tools", repoUrl: "https://github.com/example/keep", demoUrl: "https://keep.example.dev/demo", status, firstShippedAt: new Date(), submittedAt: new Date() },
    select: { id: true, seq: true },
  });
  const entry = (data: { status?: string; reviewAction: string; keptMinutes: number }) =>
    db().journalEntry.create({ data: { projectId: row.id, authorId: ids.builder, title: "Work", body: BODY, hours: 1, reviewReason: "Seen.", ...data }, select: { id: true, seq: true } });
  const open = await entry({ reviewAction: "reject", keptMinutes: 0 });
  const approved = await entry({ status: "approved", reviewAction: "partial", keptMinutes: 30 });
  return { ...row, open, approved };
}
const decision = (id: string) => db().journalEntry.findUniqueOrThrow({ where: { id }, select: { reviewAction: true, keptMinutes: true, reviewReason: true } });
const NONE = { reviewAction: null, keptMinutes: null, reviewReason: null };

describe.skipIf(!process.env.DATABASE_URL)("a reviewer's journal decisions", () => {
  beforeAll(async () => {
    const person = (name: string) => db().person.create({ data: { email: `${RUN}-${name}@example.test`, displayName: name }, select: { id: true } });
    ids.builder = (await person("builder")).id;
    ids.reviewer = (await person("reviewer")).id;
  });

  afterAll(async () => {
    await db().person.deleteMany({ where: { id: { in: [ids.builder, ids.reviewer] } } });
  });

  test("a released and retaken claim keeps them", async () => {
    const ship = await project("submitted");
    expect((await review.claimShip(IDLE, form({ ship: String(ship.seq) }))).status).toBe("saved");
    expect((await review.decideJournal(IDLE, form({ ship: String(ship.seq), journalSeq: String(ship.open.seq), hours: "0.25", reason: "Only the setup shows in the commits." }))).status).toBe("saved");
    expect((await review.releaseClaim(IDLE, form({ ship: String(ship.seq) }))).status).toBe("saved");
    expect((await review.claimShip(IDLE, form({ ship: String(ship.seq) }))).status).toBe("saved");
    expect(await decision(ship.open.id)).toEqual({ reviewAction: "partial", keptMinutes: 15, reviewReason: "Only the setup shows in the commits." });
  });

  test("shipping again clears them, except on entries already approved", async () => {
    const ship = await project("needs-changes");
    const result = await submitShip(IDLE, form({ projectId: ship.id, attested: "on", changeNote: "Added the build steps to the README, fixed the demo link, and wrote up what changed in the parser since the last review." }));
    expect(result).toMatchObject({ status: "saved" });
    expect(await decision(ship.open.id)).toEqual(NONE);
    expect(await decision(ship.approved.id)).toEqual({ reviewAction: "partial", keptMinutes: 30, reviewReason: "Seen." });
  });

  test("sending a ship back to the first pass clears them", async () => {
    const ship = await project("submitted");
    await db().project.update({ where: { id: ship.id }, data: { status: "second-pass" } });
    expect((await review.sendBackShip(IDLE, form({ ship: String(ship.seq), reason: "A second first look is needed on the commits." }))).status).toBe("saved");
    expect(await decision(ship.open.id)).toEqual(NONE);
  });
});
