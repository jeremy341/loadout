// A software ship parks for its Robert score. With Telescreen not set up nothing can score it, so a switch lets an owner or a
// final reviewer move it on without one. An owner may do so at any time, with a reason. Everything says no score was run. Run with DATABASE_URL exported and --isolate (the
// session and next/cache module mocks are process-wide).
import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { renderToReadableStream } from "react-dom/server";
import { buildAuditNote } from "@/reviewer-dash/lib/auditNote";
import { approvesWithoutFraudScore } from "./fraud/config";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `fraud-skip-${Date.now().toString(36)}`;

let viewer: Record<string, unknown> = {};
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const realHeaders = await import("next/headers");
mock.module("next/headers", () => ({ ...realHeaders, headers: async () => new Headers({ host: "desk.test" }), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
const realNavigation = await import("next/navigation");
mock.module("next/navigation", () => ({ ...realNavigation, useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), usePathname: () => "/review/spot-check", useSearchParams: () => new URLSearchParams() }));
const realSession = await import("./session");
mock.module("./session", () => ({ ...realSession, requireAccess: async () => viewer }));
const realGuard = await import("@/reviewer-dash/lib/guard");
mock.module("@/reviewer-dash/lib/guard", () => ({
  ...realGuard,
  requirePage: async () => ({ session: { slackId: viewer.id, personId: viewer.id, name: "Reviewer" }, isOwner: (viewer.access as { isOwner?: boolean }).isOwner === true, isReviewer: true, canSecondPass: true, canFraudReview: true, reviewQueues: "both" }),
  requireGuidelinesAck: async () => {},
}));

const { db } = await import("./db");
const A = await import("./review-actions");

const IDLE = { status: "idle" } as const;
const NOTE = "Approved after reviewing the repo and demo.";
const SWITCH = "LOADOUT_APPROVE_WITHOUT_FRAUD_SCORE";
const KEYS = [SWITCH, "LOADOUT_TELESCREEN_URL", "LOADOUT_TELESCREEN_KEY"] as const;
const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

function setEnv(values: Partial<Record<(typeof KEYS)[number], string>>): void {
  for (const key of KEYS) {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
}
const TELESCREEN = { LOADOUT_TELESCREEN_URL: "https://telescreen.test/api/v1/ysws", LOADOUT_TELESCREEN_KEY: "key" };

const people: string[] = [];
const projects: string[] = [];
let reviewerId = "";

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

function signIn(id: string, over: Record<string, unknown> = {}): void {
  viewer = { id, displayName: "Reviewer", access: { isOwner: true, isReviewer: true, canSecondPass: true, reviewQueues: "both", ...over } };
}

// A software ship with 10 logged hours, claimed by the signed-in reviewer for its first pass.
async function ship(name: string): Promise<{ id: string; seq: number }> {
  if (!reviewerId) reviewerId = await person("reviewer");
  signIn(reviewerId);
  const owner = await person(name);
  const now = new Date();
  const row = await db().project.create({
    data: { ownerId: owner, title: `${name} ${RUN}`.slice(0, 60), track: "Tools", status: "in-review", submittedAt: now, firstShippedAt: now, claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now },
    select: { id: true, seq: true },
  });
  projects.push(row.id);
  await db().journalEntry.create({ data: { projectId: row.id, authorId: owner, title: "Work", body: "Work on the project.", hours: 10, status: "logged" } });
  return row;
}

function form(seq: number, fields: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.set("ship", String(seq));
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const auditNote = buildAuditNote({
  "TECHNICAL FEATURES": "a concrete description of the features I checked",
  "DEFLATION REASON": "",
  "AGE JUSTIFICATION": "Not applicable for this builder",
  NOTES: "Originality and technical depth were checked against the repo and demo",
});
const approve = (seq: number) => A.reviewVerdict(IDLE, form(seq, { verdict: "approve", note: NOTE, auditNote }));
const skip = (seq: number, reason?: string) => A.skipFraudScore(IDLE, form(seq, reason === undefined ? {} : { reason }));
const stored = (id: string) => db().project.findUniqueOrThrow({ where: { id } });
const audits = (id: string, action: string) => db().auditEvent.findMany({ where: { targetId: id, action }, orderBy: { createdAt: "asc" } });

async function claim(projectId: string): Promise<void> {
  const now = new Date();
  await db().project.update({ where: { id: projectId }, data: { claimedBy: reviewerId, claimedAt: now, claimHeartbeatAt: now } });
}

async function reviewHtml(seq: number): Promise<string> {
  const { default: ReviewDetail } = await import("@/app/(reviewer)/reviewer/review/[id]/page");
  const stream = await renderToReadableStream(await ReviewDetail({ params: Promise.resolve({ id: String(seq) }), searchParams: Promise.resolve({}) }));
  await stream.allReady;
  return new Response(stream).text();
}

describe("the switch for approving without a fraud score", () => {
  test("is on only when it is exactly \"on\" and Telescreen is not configured", () => {
    expect(approvesWithoutFraudScore({})).toBe(false);
    for (const value of ["", "off", "1", "true", "ON", " on "]) expect(approvesWithoutFraudScore({ [SWITCH]: value })).toBe(false);
    expect(approvesWithoutFraudScore({ [SWITCH]: "on" })).toBe(true);
    expect(approvesWithoutFraudScore({ [SWITCH]: "on", ...TELESCREEN })).toBe(false);
    // One key alone leaves Telescreen off, as everywhere else.
    expect(approvesWithoutFraudScore({ [SWITCH]: "on", LOADOUT_TELESCREEN_KEY: "key" })).toBe(true);
  });
});

describe.skipIf(!HAS_DB)("approving without a fraud score", () => {
  beforeEach(() => setEnv({}));
  afterAll(async () => {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    await db().auditEvent.deleteMany({ where: { targetId: { in: [...projects, ...people] } } });
    await db().reviewPayout.deleteMany({ where: { projectId: { in: projects } } });
    await db().ledgerEntry.deleteMany({ where: { personId: { in: people } } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("with the switch off, or Telescreen configured, a parked ship stays parked and the desk says it waits for the score", async () => {
    const row = await ship("waits");
    expect(await approve(row.seq)).toMatchObject({ message: "Saved. Parked until Robert's fraud score clears it. The Ore stays pending." });
    for (const env of [{}, { [SWITCH]: "on", ...TELESCREEN }]) {
      setEnv(env);
      // A final reviewer waits for the score, and an owner has to say why.
      signIn(reviewerId, { isOwner: false });
      expect((await skip(row.seq, "The score is taking too long to come back.")).status).toBe("error");
      expect(await reviewHtml(row.seq)).not.toContain("Why skip the fraud score");
      signIn(reviewerId);
      expect(await skip(row.seq)).toMatchObject({ status: "error", field: "reason" });
      expect((await stored(row.id)).status).toBe("fraud-review");
      const html = await reviewHtml(row.seq);
      expect(html).toContain("Parked until Telescreen returns its fraud score");
      expect(html).not.toContain("No fraud score was run");
      expect(html).not.toContain("Continue without a fraud score");
    }
  }, 120_000);

  test("an owner moves it on at any time with a reason, which the audit record and the notes keep", async () => {
    const reason = "The builder waited a week and the repo checks out.";
    for (const [name, env] of [["owner-off", {}], ["owner-telescreen", TELESCREEN]] as const) {
      setEnv({});
      const row = await ship(name);
      expect((await approve(row.seq)).status).toBe("saved");
      setEnv(env);
      expect(await reviewHtml(row.seq)).toContain("Why skip the fraud score");
      expect((await skip(row.seq, reason)).status).toBe("saved");
      expect((await stored(row.id)).status).toBe("second-pass");
      const [skipped] = await audits(row.id, "review.fraud_skip");
      expect(skipped).toMatchObject({ actorId: reviewerId, reason });
      expect(skipped?.after).toMatchObject({ status: "second-pass", fraudScore: "not run" });
      expect((await audits(row.id, "review.note")).map((note) => (note.after as { body?: string }).body)).toEqual([`Moved to Spot check without a fraud score: ${reason}`]);
      expect(await reviewHtml(row.seq)).toContain("No fraud score was run");
      expect((await skip(row.seq, reason)).status).toBe("error");
    }
  }, 120_000);

  test("an owner or final reviewer moves it on and approves it, and the desk and the audit record say no score was run", async () => {
    const row = await ship("skipped");
    expect((await approve(row.seq)).status).toBe("saved");
    setEnv({ [SWITCH]: "on" });

    const parked = await reviewHtml(row.seq);
    expect(parked).toContain("No fraud score was run");
    expect(parked).toContain("Continue without a fraud score");

    signIn(await person("first-pass-only"), { isOwner: false, canSecondPass: false });
    expect(await skip(row.seq)).toMatchObject({ status: "error", message: "Only an owner or a final reviewer can move a ship on without a fraud score." });
    signIn(reviewerId, { isOwner: false });
    expect((await skip(row.seq)).status).toBe("saved");
    expect((await stored(row.id)).status).toBe("second-pass");
    const [skipped] = await audits(row.id, "review.fraud_skip");
    expect(skipped?.actorId).toBe(reviewerId);
    expect(skipped?.reason).toContain("No fraud score was run");
    expect(skipped?.after).toMatchObject({ status: "second-pass", fraudScore: "not run" });

    await claim(row.id);
    expect(await reviewHtml(row.seq)).toContain("No fraud score was run");
    signIn(reviewerId);
    expect(await approve(row.seq)).toMatchObject({ status: "saved", message: "Saved. Approved, and the Ore is confirmed. No fraud score was run." });
    expect((await stored(row.id)).status).toBe("approved");
    const final = (await audits(row.id, "review.verdict")).at(-1);
    expect(final?.after).toMatchObject({ verdict: "approved", fraudScore: "not run" });

    // The record outlives the switch: the approved ship still says so.
    setEnv({});
    const approved = await reviewHtml(row.seq);
    expect(approved).toContain("No fraud score was run");
    const desk = await import("@/reviewer-dash/lib/db");
    expect((await desk.listReviewAuditsForProject(row.seq)).find((audit) => audit.verdict === "approved")?.no_fraud_score).toBe(true);
  }, 120_000);

  test("a ship with a score says nothing about a missing one, and hardware and held ships are refused", async () => {
    const scored = await ship("scored");
    expect((await approve(scored.seq)).status).toBe("saved");
    const { submittedAt, seq } = await stored(scored.id);
    const { robertExternalId } = await import("./fraud/robert");
    await db().fraudCheck.create({ data: { projectId: scored.id, kind: "robert", status: "cleared", score: 9, summary: "Telescreen scored this 9/10.", detail: { externalId: robertExternalId(seq, submittedAt) } } });
    await db().project.update({ where: { id: scored.id }, data: { status: "second-pass" } });
    await claim(scored.id);
    setEnv({ [SWITCH]: "on" });
    expect(await reviewHtml(scored.seq)).not.toContain("No fraud score was run");
    expect(await approve(scored.seq)).toMatchObject({ message: "Saved. Approved, and the Ore is confirmed." });
    expect((await audits(scored.id, "review.verdict")).at(-1)?.after).not.toHaveProperty("fraudScore");

    const held = await ship("held");
    setEnv({});
    expect((await approve(held.seq)).status).toBe("saved");
    setEnv({ [SWITCH]: "on" });
    expect((await A.placeHold(IDLE, form(held.seq, { reason: "Checking something first." }))).status).toBe("saved");
    expect((await skip(held.seq)).status).toBe("error");
    expect((await stored(held.id)).status).toBe("fraud-review");

    const { default: SpotCheckPage } = await import("@/app/(reviewer)/reviewer/review/(tabs)/spot-check/page");
    const stream = await renderToReadableStream(await SpotCheckPage({ searchParams: Promise.resolve({}) }));
    await stream.allReady;
    const html = await new Response(stream).text();
    expect(html).toContain("No fraud score will come");
    expect(html).not.toContain("Waiting for a fraud score");
  }, 120_000);
});
