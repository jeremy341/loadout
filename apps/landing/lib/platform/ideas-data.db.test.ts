import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { blockBuilder, isBlockedEitherWay } from "./blocks-data";
import { applyToIdea, createIdea, decideApplication, listIdeas, setIdeaStatus, voteIdea } from "./ideas-data";
import { getIdea } from "./ideas-view-data";
import { MAX_OPEN_IDEAS } from "./ideas";
import { settledOrBlocked, transactionBackendPid } from "./lock-waits.test-helper";

const RUN = `ideas-${Date.now().toString(36)}`;
const personIds: string[] = [];
let authorId = "";

const draft = (n: number) => ({ title: `Audit idea ${n}`, body: "A long enough body for an idea post, written for the audit." });

describe.skipIf(!process.env.DATABASE_URL)("idea limits and status changes under concurrency", () => {
  beforeAll(async () => {
    const author = await db().person.create({
      data: { email: `${RUN}-author@example.test`, displayName: "Audit author", handle: `${RUN.replace(/-/g, "")}a` },
      select: { id: true },
    });
    authorId = author.id;
    personIds.push(author.id);
  });

  afterAll(async () => {
    if (personIds.length) {
      await db().idea.deleteMany({ where: { authorId: { in: personIds } } });
      await db().person.deleteMany({ where: { id: { in: personIds } } });
    }
  });

  test("concurrent new ideas do not exceed the open-idea limit", async () => {
    await Promise.all(Array.from({ length: MAX_OPEN_IDEAS + 3 }, (_, n) => createIdea(authorId, draft(n))));
    expect(await db().idea.count({ where: { authorId, status: "open" } })).toBe(MAX_OPEN_IDEAS);
  });

  test("concurrent reopenings do not exceed the open-idea limit", async () => {
    await db().idea.deleteMany({ where: { authorId } });
    await db().idea.createMany({
      data: Array.from({ length: MAX_OPEN_IDEAS - 1 }, (_, n) => ({ authorId, title: `Open ${n}`, body: "An open idea body of some length.", status: "open" })),
    });
    const [first, second] = await db().idea.createManyAndReturn({
      data: ["A", "B"].map((name) => ({ authorId, title: `Closed ${name}`, body: "A closed idea body of some length.", status: "closed" })),
      select: { id: true },
    });
    let reopenFirst: Promise<unknown> | undefined;
    let reopenSecond: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      // Holding the first idea's row stops its reopening after it has counted. The second then runs with that count unwritten.
      await tx.$queryRaw`SELECT "id" FROM "Idea" WHERE "id" = ${first.id} FOR UPDATE`;
      reopenFirst = setIdeaStatus(authorId, first.id, "open");
      await settledOrBlocked(reopenFirst, 1, blockerPid);
      reopenSecond = setIdeaStatus(authorId, second.id, "open");
      await settledOrBlocked(reopenSecond, 2, blockerPid);
    });
    await Promise.all([reopenFirst, reopenSecond]);
    expect(await db().idea.count({ where: { authorId, status: "open" } })).toBe(MAX_OPEN_IDEAS);
  });

  test("a close does not overwrite an acceptance that committed first", async () => {
    await db().idea.deleteMany({ where: { authorId } });
    const idea = await db().idea.create({ data: { authorId, title: "Taken soon", body: "An idea body of some length here.", status: "open" }, select: { id: true } });
    let pending: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.idea.update({ where: { id: idea.id }, data: { status: "taken" } });
      pending = setIdeaStatus(authorId, idea.id, "closed");
      await settledOrBlocked(pending, 1, blockerPid);
    });
    const result = (await pending) as { ok: boolean };
    expect(result.ok).toBe(false);
    expect((await db().idea.findUnique({ where: { id: idea.id }, select: { status: true } }))?.status).toBe("taken");
  });

  test("an acceptance does not take the idea when the application was answered first", async () => {
    await db().idea.deleteMany({ where: { authorId } });
    const applicant = await db().person.create({
      data: { email: `${RUN}-applicant@example.test`, displayName: "Audit applicant", handle: `${RUN.replace(/-/g, "")}p` },
      select: { id: true },
    });
    personIds.push(applicant.id);
    const idea = await db().idea.create({ data: { authorId, title: "Applied to", body: "An idea body of some length here.", status: "open" }, select: { id: true } });
    const application = await db().ideaCollabApplication.create({
      data: { ideaId: idea.id, personId: applicant.id, message: "I can help with this one, and I have time next week." },
      select: { id: true },
    });
    let pending: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.ideaCollabApplication.update({ where: { id: application.id }, data: { status: "declined" } });
      pending = decideApplication(authorId, application.id, "accept");
      await settledOrBlocked(pending, 1, blockerPid);
    });
    const result = (await pending) as { ok: boolean };
    expect(result.ok).toBe(false);
    expect((await db().idea.findUnique({ where: { id: idea.id }, select: { status: true } }))?.status).toBe("open");
  });
  test("vote totals and the viewer's own vote come out the same as one row per vote", async () => {
    const [up1, up2, down1] = await Promise.all([
      db().person.create({ data: { email: `${RUN}-up1@example.test`, displayName: "Voter up 1" }, select: { id: true } }),
      db().person.create({ data: { email: `${RUN}-up2@example.test`, displayName: "Voter up 2" }, select: { id: true } }),
      db().person.create({ data: { email: `${RUN}-down1@example.test`, displayName: "Voter down 1" }, select: { id: true } }),
    ]);
    personIds.push(up1.id, up2.id, down1.id);
    await db().idea.deleteMany({ where: { authorId } });
    const idea = await db().idea.create({ data: { authorId, title: "Voted on", body: "An idea body of some length here.", status: "open" }, select: { id: true } });
    await db().ideaVote.createMany({
      data: [
        { ideaId: idea.id, personId: up1.id, value: 1 },
        { ideaId: idea.id, personId: up2.id, value: 1 },
        { ideaId: idea.id, personId: down1.id, value: -1 },
      ],
    });
    const [asDown] = await listIdeas(down1.id);
    expect(asDown).toMatchObject({ id: idea.id, score: 1, up: 2, down: 1, myVote: -1 });
    const [asOther] = await listIdeas(up1.id);
    expect(asOther).toMatchObject({ score: 1, up: 2, down: 1, myVote: 1 });
    expect(await voteIdea(up2.id, idea.id, 0)).toMatchObject({ ok: true, score: 0, up: 1, down: 1, myVote: 0 });
    expect(await getIdea(down1.id, idea.id)).toMatchObject({ score: 0, up: 1, down: 1, myVote: -1 });
  });
  test("a decline that finds the application already accepted reports a refusal, not success", async () => {
    await db().idea.deleteMany({ where: { authorId } });
    const applicant = await db().person.create({
      data: { email: `${RUN}-declined@example.test`, displayName: "Decline applicant", handle: `${RUN.replace(/-/g, "")}d` },
      select: { id: true },
    });
    personIds.push(applicant.id);
    const idea = await db().idea.create({ data: { authorId, title: "Declined late", body: "An idea body of some length here.", status: "open" }, select: { id: true } });
    const application = await db().ideaCollabApplication.create({
      data: { ideaId: idea.id, personId: applicant.id, message: "I can help with this one, and I have time next week." },
      select: { id: true },
    });
    let pending: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      // An accept that has not committed yet: the decline's conditional update waits for it, then finds nothing pending.
      await tx.ideaCollabApplication.update({ where: { id: application.id }, data: { status: "accepted" } });
      pending = decideApplication(authorId, application.id, "decline");
      await settledOrBlocked(pending, 1, blockerPid);
    });
    const result = (await pending) as { ok: boolean };
    expect(result.ok).toBe(false);
    expect((await db().ideaCollabApplication.findUnique({ where: { id: application.id }, select: { status: true } }))?.status).toBe("accepted");
  });

  test("a block that commits while an application is being written leaves no pending application between the pair", async () => {
    await db().idea.deleteMany({ where: { authorId } });
    const handle = `${RUN.replace(/-/g, "")}b`;
    const applicant = await db().person.create({
      data: { email: `${RUN}-blocked@example.test`, displayName: "Blocked applicant", handle },
      select: { id: true },
    });
    personIds.push(applicant.id);
    const idea = await db().idea.create({ data: { authorId, title: "Blocked race", body: "An idea body of some length here.", status: "open" }, select: { id: true } });
    let applied: Promise<unknown> | undefined;
    let blocking: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      // The application is still open when the author blocks the applicant: it holds the applicant's row and waits on the idea.
      await tx.$queryRaw`SELECT "id" FROM "Idea" WHERE "id" = ${idea.id} FOR UPDATE`;
      applied = applyToIdea(applicant.id, idea.id, "I can help with this one, and I have time next week.");
      await settledOrBlocked(applied, 1, blockerPid);
      blocking = blockBuilder(authorId, handle);
      // A block that must wait for the application ends the wait with the application decided; one that does not wait has committed.
      await settledOrBlocked(blocking, 2, blockerPid);
    });
    await Promise.all([applied, blocking]);
    expect(await db().ideaCollabApplication.count({ where: { ideaId: idea.id, personId: applicant.id, status: "pending" } })).toBe(0);
    expect(await isBlockedEitherWay(authorId, applicant.id)).toBe(true);
  });

  test("an acceptance does not take an idea that was closed first", async () => {
    await db().idea.deleteMany({ where: { authorId } });
    const applicant = await db().person.create({ data: { email: `${RUN}-closed@example.test`, displayName: "Closed applicant" }, select: { id: true } });
    personIds.push(applicant.id);
    const idea = await db().idea.create({ data: { authorId, title: "Closed first", body: "An idea body of some length here.", status: "open" }, select: { id: true } });
    const application = await db().ideaCollabApplication.create({
      data: { ideaId: idea.id, personId: applicant.id, message: "I can help with this one, and I have time next week." },
      select: { id: true },
    });
    let pending: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.idea.update({ where: { id: idea.id }, data: { status: "closed" } });
      pending = decideApplication(authorId, application.id, "accept");
      await settledOrBlocked(pending, 1, blockerPid);
    });
    expect(((await pending) as { ok: boolean }).ok).toBe(false);
    expect((await db().idea.findUnique({ where: { id: idea.id }, select: { status: true } }))?.status).toBe("closed");
    expect((await db().ideaCollabApplication.findUnique({ where: { id: application.id }, select: { status: true } }))?.status).toBe("pending");
  });

  test("two accepts at once on one idea take one and refuse the other", async () => {
    await db().idea.deleteMany({ where: { authorId } });
    const idea = await db().idea.create({ data: { authorId, title: "Two accepts", body: "An idea body of some length here.", status: "open" }, select: { id: true } });
    const applications: string[] = [];
    for (const name of ["first", "second"]) {
      const applicant = await db().person.create({ data: { email: `${RUN}-two-${name}@example.test`, displayName: `Two ${name}` }, select: { id: true } });
      personIds.push(applicant.id);
      const row = await db().ideaCollabApplication.create({
        data: { ideaId: idea.id, personId: applicant.id, message: "I can help with this one, and I have time next week." },
        select: { id: true },
      });
      applications.push(row.id);
    }
    const accepts: Promise<{ ok: boolean }>[] = [];
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.$queryRaw`SELECT "id" FROM "Idea" WHERE "id" = ${idea.id} FOR UPDATE`;
      for (const [index, id] of applications.entries()) {
        accepts.push(decideApplication(authorId, id, "accept"));
        accepts[index].catch(() => {});
        await settledOrBlocked(accepts[index], index + 1, blockerPid);
      }
    });
    const results = await Promise.all(accepts);
    expect(results.map((result) => result.ok).sort()).toEqual([false, true]);
    const statuses = await db().ideaCollabApplication.findMany({ where: { ideaId: idea.id }, select: { status: true } });
    expect(statuses.map((row) => row.status).sort()).toEqual(["accepted", "declined"]);
  });

  test("an application cannot land after a concurrent accept took the idea", async () => {
    await db().idea.deleteMany({ where: { authorId } });
    const applicant = await db().person.create({
      data: { email: `${RUN}-late@example.test`, displayName: "Late applicant", handle: `${RUN.replace(/-/g, "")}l` },
      select: { id: true },
    });
    personIds.push(applicant.id);
    const idea = await db().idea.create({ data: { authorId, title: "Taken first", body: "An idea body of some length here.", status: "open" }, select: { id: true } });
    let pending: Promise<unknown> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.idea.update({ where: { id: idea.id }, data: { status: "taken" } });
      pending = applyToIdea(applicant.id, idea.id, "I can help with this one, and I have time next week.");
      await settledOrBlocked(pending, 1, blockerPid);
    });
    const result = (await pending) as { ok: boolean };
    expect(result.ok).toBe(false);
    expect(await db().ideaCollabApplication.count({ where: { ideaId: idea.id, personId: applicant.id } })).toBe(0);
  });
});
