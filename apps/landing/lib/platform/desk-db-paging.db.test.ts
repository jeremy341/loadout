// The Projects list and the review history read one page from the database. Each is checked against the reading it replaces, which
// loads every row and filters in memory: same rows, same order, same access rules.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";

const desk = await import("@/reviewer-dash/lib/db");
const { pageProjects } = await import("@/reviewer-dash/lib/projectPage");
const { pageReviewAudits } = await import("@/reviewer-dash/lib/auditPage");
const { canReadReviewEvidence } = await import("@/reviewer-dash/lib/reviewAccess");

const RUN = `dbp${Date.now().toString(36)}`;
const ids = { builder: "", reviewer: "" };
const env = process.env as Record<string, string | undefined>;

async function inProduction<T>(work: () => Promise<T>): Promise<T> {
  const before = env.NODE_ENV;
  env.NODE_ENV = "production";
  try {
    return await work();
  } finally {
    env.NODE_ENV = before;
  }
}

const VIEWERS = [
  { reviewQueues: "both", canFraudReview: true },
  { reviewQueues: "both", canFraudReview: false },
  { reviewQueues: "software", canFraudReview: false },
  { reviewQueues: "hardware", canFraudReview: true },
] as const;

const range = (skip: number, take: number) => () => ({ skip, take });

describe.skipIf(!process.env.DATABASE_URL)("lists paged in the database", () => {
  beforeAll(async () => {
    for (const key of Object.keys(ids) as (keyof typeof ids)[]) {
      ids[key] = (await db().person.create({ data: { email: `${RUN}-${key}@example.test`, displayName: `${RUN}${key}`, handle: `${RUN}${key}` }, select: { id: true } })).id;
    }
    const statuses = ["draft", "submitted", "in-review", "fraud-review", "second-pass", "needs-changes", "approved", "banned"];
    const tracks = ["Tools", "Hardware", "Compute", null];
    for (let index = 0; index < 24; index += 1) {
      const at = new Date(Date.UTC(2026, 0, 1 + index));
      await db().project.create({
        data: {
          ownerId: ids.builder,
          title: index === 3 ? `${RUN} 100% done_now` : `${RUN} Ship ${index}`,
          status: statuses[index % statuses.length],
          track: tracks[index % tracks.length],
          archivedAt: index % 11 === 0 ? at : null,
          createdAt: at,
          submittedAt: at,
          firstShippedAt: at,
        },
      });
    }
    const projects = await db().project.findMany({ where: { ownerId: ids.builder }, select: { id: true }, orderBy: { createdAt: "asc" } });
    const verdicts = [["review.verdict", "approved"], ["review.unship", undefined], ["review.sendback", "sent_back"], ["review.verdict", "needs_changes"], ["review.claim", undefined]] as const;
    for (const [index, project] of projects.entries()) {
      const [action, verdict] = verdicts[index % verdicts.length];
      await db().auditEvent.create({ data: { actorId: ids.reviewer, action, targetType: "project", targetId: project.id, reason: "Because.", after: verdict ? { verdict } : {}, createdAt: new Date(Date.UTC(2026, 1, 1 + index)) } });
    }
  });

  afterAll(async () => {
    const people = Object.values(ids);
    const projects = (await db().project.findMany({ where: { ownerId: { in: people } }, select: { id: true } })).map((project) => project.id);
    await db().auditEvent.deleteMany({ where: { OR: [{ targetId: { in: projects } }, { actorId: { in: people } }] } });
    await db().project.deleteMany({ where: { id: { in: projects } } });
    await db().person.deleteMany({ where: { id: { in: people } } });
  });

  test("projects match the full list for every viewer, filter and page", async () => {
    await inProduction(async () => {
      for (const viewer of VIEWERS) {
        for (const [archived, includeArchived] of [[false, false], [false, true], [true, false]]) {
          const held = (await desk.listProjects(RUN, { archived, includeArchived, limit: Infinity })).filter((p) => canReadReviewEvidence(viewer, p));
          for (const [status, track] of [["", ""], ["shipped", ""], ["second_review", ""], ["", "Hardware"], ["approved", "Tools"], ["submitted", ""], ["draft", ""]]) {
            const wanted = held.filter((p) => (!status || p.status === status) && (!track || p.track === track));
            const found = await pageProjects(viewer, { q: RUN, archived, includeArchived, status, track, page: "2", per: 5 });
            const cut = wanted.length > 5 ? wanted.slice(5, 10) : wanted.slice(0, 5);
            expect(JSON.stringify([viewer, archived, includeArchived, status, track, found.total])).toBe(JSON.stringify([viewer, archived, includeArchived, status, track, wanted.length]));
            expect(found.rows.map((p) => p.id)).toEqual(cut.map((p) => p.id));
            expect(found.statuses).toEqual([...new Set(held.map((p) => p.status))].sort());
            expect(found.tracks).toEqual([...new Set(held.flatMap((p) => (p.track ? [p.track] : [])))].sort());
          }
        }
      }
    });
  });

  test("a project search takes % and _ as letters, and a number", async () => {
    await inProduction(async () => {
      const options = { archived: false, includeArchived: true, status: "", track: "", per: 25 };
      const exact = await pageProjects(VIEWERS[0], { ...options, q: `${RUN} 100% done_` });
      expect(exact.rows.map((p) => p.name)).toEqual([`${RUN} 100% done_now`]);
      expect((await pageProjects(VIEWERS[0], { ...options, q: `${RUN}%Ship` })).total).toBe(0);
      expect((await pageProjects(VIEWERS[0], { ...options, q: `#${exact.rows[0].id}` })).rows.map((p) => p.id)).toEqual([exact.rows[0].id]);
    });
  });

  test("sample ships merge into the same order as the full list", async () => {
    const all = (await desk.listProjects(undefined, { includeArchived: false, limit: Infinity })).filter((p) => canReadReviewEvidence(VIEWERS[0], p));
    const found = await pageProjects(VIEWERS[0], { archived: false, includeArchived: false, status: "", track: "", page: "2", per: 10 });
    expect(found.total).toBe(all.length);
    expect(found.rows.map((p) => p.id)).toEqual(all.slice(10, 20).map((p) => p.id));
  });

  test("a page of the history matches the whole history", async () => {
    for (const production of [true, false]) {
      const check = async () => {
        const all = await desk.listReviewAudits(Infinity);
        const read = await pageReviewAudits({ range: range(3, 7) });
        expect(read.total).toBe(all.length);
        expect(read.rows.map((row) => [row.project_id, row.created_at])).toEqual(all.slice(3, 10).map((row) => [row.project_id, row.created_at]));
      };
      await (production ? inProduction(check) : check());
    }
  });

  test("a reviewer's recent reviews leave out unships, send backs and claims", async () => {
    await inProduction(async () => {
      const read = await pageReviewAudits({ reviewer: { personId: ids.reviewer, slackId: ids.reviewer }, reviewsOnly: true, range: range(0, 5) });
      const all = (await desk.listReviewAudits(Infinity, ids.reviewer)).filter((row) => row.verdict === "approved" || row.verdict === "needs_changes");
      expect(read.total).toBe(all.length);
      expect(read.rows.map((row) => row.project_id)).toEqual(all.slice(0, 5).map((row) => row.project_id));
    });
  });
});
