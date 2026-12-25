// The review desk is told when an erasure request is about to reach a ship it still has to settle, against the real database. Run
// with DATABASE_URL exported and --isolate (the session and next module mocks are process-wide).
import { afterAll, describe, expect, mock, test } from "bun:test";
import { renderToReadableStream } from "react-dom/server";

const HAS_DB = Boolean(process.env.DATABASE_URL);
const RUN = `erasure-notice-${Date.now().toString(36)}`;
const DAY = 86_400_000;

let viewerId = "";
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
const realHeaders = await import("next/headers");
mock.module("next/headers", () => ({ ...realHeaders, headers: async () => new Headers({ host: "desk.test" }), cookies: async () => ({ get: () => undefined, getAll: () => [] }) }));
const realNavigation = await import("next/navigation");
mock.module("next/navigation", () => ({ ...realNavigation, useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }), usePathname: () => "/review", useSearchParams: () => new URLSearchParams() }));
const realGuard = await import("@/reviewer-dash/lib/guard");
mock.module("@/reviewer-dash/lib/guard", () => ({
  ...realGuard,
  requirePage: async () => ({ session: { slackId: viewerId, personId: viewerId, name: "Reviewer" }, isOwner: true, isReviewer: true, canSecondPass: true, canFraudReview: true, canOpenFullQueue: true, reviewQueues: "both" }),
  requireGuidelinesAck: async () => {},
}));

const { db } = await import("./db");

const people: string[] = [];
const projects: string[] = [];

async function person(name: string): Promise<string> {
  const row = await db().person.create({ data: { email: `${RUN}-${name}-${people.length}@example.test`, displayName: `${name} ${RUN}` }, select: { id: true } });
  people.push(row.id);
  return row.id;
}

async function ship(ownerId: string, over: Record<string, unknown> = {}, team: { personId: string; status: string }[] = []) {
  const now = new Date();
  const row = await db().project.create({
    data: { ownerId, title: `Ship ${projects.length} ${RUN}`.slice(0, 60), track: "Tools", status: "submitted", submittedAt: now, firstShippedAt: now, ...over },
    select: { id: true, seq: true, title: true },
  });
  projects.push(row.id);
  for (const member of team) await db().projectCollaborator.create({ data: { projectId: row.id, personId: member.personId, status: member.status, invitedById: ownerId } });
  return row;
}

async function erasure(personId: string, over: { status?: string; requestedAt?: Date; scheduledFor?: Date } = {}) {
  const requestedAt = over.requestedAt ?? new Date("2027-01-01T10:00:00.000Z");
  await db().erasureRequest.create({ data: { personId, status: over.status ?? "requested", requestedAt, scheduledFor: over.scheduledFor ?? new Date(requestedAt.getTime() + 14 * DAY) } });
}

const held = () => ({ heldAt: new Date(), heldBy: viewerId, holdReason: "Checking the commit history." });

async function render(element: Promise<React.ReactNode>): Promise<string> {
  const stream = await renderToReadableStream(await element);
  await stream.allReady;
  return new Response(stream).text();
}

describe.skipIf(!HAS_DB)("erasure requests on the review desk", () => {
  afterAll(async () => {
    await db().banProposal.deleteMany({ where: { personId: { in: people } } });
    await db().erasureRequest.deleteMany({ where: { personId: { in: people } } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("a held ship or one with an undecided ban proposal is named with the day erasure completes", async () => {
    viewerId = await person("viewer");
    const { erasureNotices } = await import("./erasure-notice");

    const author = await person("author");
    await erasure(author);
    const heldShip = await ship(author, held());

    const owner = await person("owner");
    const teammate = await person("teammate");
    await erasure(teammate, { requestedAt: new Date("2027-01-05T10:00:00.000Z") });
    const flagged = await ship(owner, { status: "second-pass", proposedBanBy: viewerId, proposedBanReason: "Copied work." }, [{ personId: teammate, status: "accepted" }]);

    const reported = await person("reported");
    await erasure(reported);
    const reportedShip = await ship(reported);
    await db().banProposal.create({ data: { personId: reported, proposedById: viewerId, reason: "Copied another builder's project." } });

    const linkedOwner = await person("linked-owner");
    await erasure(linkedOwner);
    const linked = await ship(linkedOwner);
    await db().banProposal.create({ data: { personId: linkedOwner, projectId: linked.id, proposedById: viewerId, reason: "Copied another builder's project." } });

    // Nothing to settle: no request, a cancelled one, an ordinary waiting ship, a decided proposal, and an invite never accepted.
    const staying = await ship(await person("staying"), held());
    const cancelledAuthor = await person("cancelled");
    await erasure(cancelledAuthor, { status: "cancelled" });
    const cancelled = await ship(cancelledAuthor, held());
    const waiting = await ship(author);
    const decidedAuthor = await person("decided");
    await erasure(decidedAuthor);
    const decided = await ship(decidedAuthor);
    await db().banProposal.create({ data: { personId: decidedAuthor, projectId: decided.id, proposedById: viewerId, reason: "Copied another builder's project.", status: "overturned" } });
    const invitee = await person("invitee");
    await erasure(invitee);
    const invited = await ship(await person("inviter"), held(), [{ personId: invitee, status: "invited" }]);

    const all = [heldShip, flagged, reportedShip, linked, staying, cancelled, waiting, decided, invited].map((row) => row.seq);
    const notices = await erasureNotices(all, { viewerId });
    expect([...notices.keys()].sort((a, b) => a - b)).toEqual([heldShip.seq, flagged.seq, reportedShip.seq, linked.seq]);
    expect(notices.get(heldShip.seq)).toEqual({ completesAt: new Date("2027-01-15T10:00:00.000Z"), held: true, banProposal: false });
    expect(notices.get(flagged.seq)).toEqual({ completesAt: new Date("2027-01-19T10:00:00.000Z"), held: false, banProposal: true });
    expect(notices.get(reportedShip.seq)?.banProposal).toBe(true);

    // The job waits for the longer of the stored date and the configured grace period.
    expect((await erasureNotices([heldShip.seq], { viewerId, graceDays: 30 })).get(heldShip.seq)?.completesAt).toEqual(new Date("2027-01-31T10:00:00.000Z"));
    // Someone on the ship's own team is not told what their teammate asked for.
    expect((await erasureNotices([flagged.seq], { viewerId: owner })).size).toBe(0);
    expect((await erasureNotices([flagged.seq], { viewerId: teammate })).size).toBe(0);
  }, 60_000);

  test("the queue row and the review page show the notice", async () => {
    viewerId = await person("desk-viewer");
    const author = await person("desk-author");
    await erasure(author);
    const firstPass = await ship(author, held());
    const spotCheck = await ship(author, { ...held(), status: "second-pass", firstPassBy: viewerId, firstPassAt: new Date(), firstPassMinutes: 60 });

    const { default: QueuePage } = await import("@/app/(reviewer)/reviewer/review/(tabs)/page");
    const queue = await render(QueuePage({ searchParams: Promise.resolve({ q: firstPass.title }) }));
    expect(queue).toContain("Erasure 15 Jan 2027");

    const { default: SpotCheckPage } = await import("@/app/(reviewer)/reviewer/review/(tabs)/spot-check/page");
    const spot = await render(SpotCheckPage({ searchParams: Promise.resolve({ q: spotCheck.title }) }));
    expect(spot).toContain("Erasure 15 Jan 2027");

    const { default: ReviewDetail } = await import("@/app/(reviewer)/reviewer/review/[id]/page");
    const page = await render(ReviewDetail({ params: Promise.resolve({ id: String(firstPass.seq) }), searchParams: Promise.resolve({}) }));
    expect(page).toContain("Account erasure completes on 15 Jan 2027");

    const calm = await ship(await person("desk-calm"), held());
    const other = await render(ReviewDetail({ params: Promise.resolve({ id: String(calm.seq) }), searchParams: Promise.resolve({}) }));
    expect(other).not.toContain("Account erasure completes");
  }, 120_000);
});
