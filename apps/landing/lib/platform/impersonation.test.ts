import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "./db";
import { settledOrBlocked, transactionBackendPid } from "./lock-waits.test-helper";
import {
  ADMIN_ROLE,
  endImpersonation,
  impersonationEnabled,
  IMPERSONATION_MINUTES,
  impersonationExpiry,
  mayImpersonate,
  readImpersonation,
  startImpersonation,
  SUBJECT_REFUSAL_MESSAGE,
  subjectRefusal,
} from "./impersonation";
import { createSession, hashToken, readSessionViewer } from "./session";

const OWNERS = ["boss@imp-test.example"];
const person = (email: string, roles: string[]) => ({ id: email, email, roles });

describe("mayImpersonate (the owner's access matrix)", () => {
  test("an owner may", () => {
    expect(mayImpersonate(person("boss@imp-test.example", []), OWNERS)).toBe(true);
  });

  test("a plain reviewer may not, a reviewer holding the admin marker may", () => {
    expect(mayImpersonate(person("r@imp-test.example", ["reviewer"]), OWNERS)).toBe(false);
    expect(mayImpersonate(person("r@imp-test.example", ["reviewer", ADMIN_ROLE]), OWNERS)).toBe(true);
  });

  test("the admin marker alone opens nothing: it needs the reviewer role beside it", () => {
    expect(mayImpersonate(person("a@imp-test.example", [ADMIN_ROLE]), OWNERS)).toBe(false);
    expect(mayImpersonate(person("h@imp-test.example", ["helper", ADMIN_ROLE]), OWNERS)).toBe(false);
  });

  test("no_review takes the reviewer role away, admin marker or not", () => {
    expect(mayImpersonate(person("r@imp-test.example", ["reviewer", "no_review", ADMIN_ROLE]), OWNERS)).toBe(false);
  });

  test("a builder may not", () => {
    expect(mayImpersonate(person("b@imp-test.example", []), OWNERS)).toBe(false);
  });
});

describe("impersonationEnabled", () => {
  test("production is off by default and only the explicit 1 enables the capability", () => {
    expect(impersonationEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(impersonationEnabled({ NODE_ENV: "production", LOADOUT_IMPERSONATION_ENABLED: "true" })).toBe(false);
    expect(impersonationEnabled({ NODE_ENV: "production", LOADOUT_IMPERSONATION_ENABLED: "1" })).toBe(true);
  });
});

describe("subjectRefusal", () => {
  const actor = person("boss@imp-test.example", []);
  const subject = (email: string, roles: string[] = [], bannedAt: Date | null = null, erasureRequested = false) => ({ ...person(email, roles), bannedAt, erasureRequested });

  test("refuses yourself, an owner, an admin and a banned account, with the specific reason kept internal", () => {
    const refusals = [
      subjectRefusal(actor, subject("boss@imp-test.example"), OWNERS),
      subjectRefusal(actor, { ...subject("other@imp-test.example"), id: "boss@imp-test.example" }, OWNERS),
      subjectRefusal(actor, subject("OWNER2@imp-test.example"), ["owner2@imp-test.example"]),
      subjectRefusal(actor, subject("x@imp-test.example", [ADMIN_ROLE]), OWNERS),
      subjectRefusal(actor, subject("y@imp-test.example", [], new Date()), OWNERS),
      subjectRefusal(actor, subject("z@imp-test.example", [], null, true), OWNERS),
    ];
    const reasons = [/themselves/i, /themselves/i, /owner/i, /admin/i, /banned/i, /erasure/i];
    refusals.forEach((refusal, i) => expect(refusal?.reason).toMatch(reasons[i]));
    // Every refusal yields exactly one generic message externally; none of the specific reasons leak into it.
    for (const refusal of refusals) expect(refusal?.message).toBe(SUBJECT_REFUSAL_MESSAGE);
    for (const refusal of refusals) expect(refusal?.message).not.toMatch(/yourself|owner|admin|banned/);
  });

  test("allows a builder, and a reviewer", () => {
    expect(subjectRefusal(actor, subject("b@imp-test.example"), OWNERS)).toBeNull();
    expect(subjectRefusal(actor, subject("r@imp-test.example", ["reviewer"]), OWNERS)).toBeNull();
  });
});

describe("impersonationExpiry", () => {
  test("lasts the one hour Stasis uses", () => {
    const now = new Date("2026-11-19T10:00:00Z");
    expect(impersonationExpiry(now).getTime() - now.getTime()).toBe(IMPERSONATION_MINUTES * 60_000);
    expect(IMPERSONATION_MINUTES).toBe(60);
  });
});

// The lifecycle runs against the local Postgres (bun test with DATABASE_URL from .env.local). Every person is created here under a
// unique run id and removed afterwards, with their audit rows, so the seed and other tests are untouched.
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const email = (name: string) => `${name}-${RUN}@imp-test.example`;
const ids: Record<string, string> = {};
let savedOwners: string | undefined;
let savedImpersonationEnabled: string | undefined;

const audits = (action: string, actorId: string) => db().auditEvent.findMany({ where: { action, actorId }, orderBy: { createdAt: "asc" } });
const REASON = "Checking what the builder sees on the shop page.";

describe.skipIf(!process.env.DATABASE_URL)("impersonation lifecycle", () => {
  beforeAll(async () => {
    savedOwners = process.env.LOADOUT_OWNER_EMAILS;
    savedImpersonationEnabled = process.env.LOADOUT_IMPERSONATION_ENABLED;
    process.env.LOADOUT_OWNER_EMAILS = [email("owner"), email("owner2")].join(",");
    process.env.LOADOUT_IMPERSONATION_ENABLED = "1";
    const names = ["owner", "owner2", "admin", "admin2", "reviewer", "builder", "builder2", "banned"];
    const people = await db().person.createManyAndReturn({
      data: names.map((name) => ({
        email: email(name),
        displayName: `Imp ${name}`,
        ...(name === "banned" ? { bannedAt: new Date() } : {}),
      })),
      select: { id: true, email: true },
    });
    const idsByEmail = new Map(people.map(({ id, email }) => [email, id]));
    for (const name of names) {
      const id = idsByEmail.get(email(name));
      if (!id) throw new Error(`Missing impersonation test fixture ${name}.`);
      ids[name] = id;
    }
    await db().roleGrant.createMany({
      data: [
        { personId: ids.admin, role: "reviewer" },
        { personId: ids.admin, role: ADMIN_ROLE },
        { personId: ids.admin2, role: "reviewer" },
        { personId: ids.admin2, role: ADMIN_ROLE },
        { personId: ids.reviewer, role: "reviewer" },
      ],
    });
  });

  afterAll(async () => {
    process.env.LOADOUT_OWNER_EMAILS = savedOwners;
    if (savedOwners === undefined) delete process.env.LOADOUT_OWNER_EMAILS;
    process.env.LOADOUT_IMPERSONATION_ENABLED = savedImpersonationEnabled;
    if (savedImpersonationEnabled === undefined) delete process.env.LOADOUT_IMPERSONATION_ENABLED;
    const all = Object.values(ids);
    await db().erasureRequest.deleteMany({ where: { personId: { in: all } } });
    await db().auditEvent.deleteMany({ where: { OR: [{ actorId: { in: all } }, { targetId: { in: all } }] } });
    await db().person.deleteMany({ where: { id: { in: all } } });
  });

  test("start issues an impersonation-only credential and an audited actor-subject pair", async () => {
    const started = await startImpersonation({ actorId: ids.owner, subjectId: ids.builder, reason: REASON });
    if (!started.ok) throw new Error(started.message);

    const hash = hashToken(started.token);
    expect(await db().session.findUnique({ where: { tokenHash: hash } })).toBeNull();
    expect(await readSessionViewer(started.token)).toBeNull();

    // Legacy rows from the shared-token implementation must not turn this credential into a participant Session.
    await db().session.create({ data: { personId: ids.builder, tokenHash: hash, expiresAt: started.expiresAt } });
    expect(await readSessionViewer(started.token)).toBeNull();
    await db().session.deleteMany({ where: { tokenHash: hash } });

    const row = await db().impersonation.findUnique({ where: { tokenHash: hash } });
    expect(row).toMatchObject({ id: started.impersonationId, actorId: ids.owner, subjectId: ids.builder, reason: REASON, endedAt: null });
    // The raw token is never stored, on the Session or on the row.
    expect(JSON.stringify(row)).not.toContain(started.token);

    const [start] = await audits("impersonation.start", ids.owner);
    expect(start).toMatchObject({ targetType: "Person", targetId: ids.builder, reason: REASON });
    expect(start.after).toMatchObject({ impersonationId: started.impersonationId, subjectId: ids.builder });
    // The owner's own session was never touched: they hold none here, and no session exists for the owner now.
    expect(await db().session.count({ where: { personId: ids.owner } })).toBe(0);
  });

  test("an ordinary participant session token is not an impersonation credential", async () => {
    const session = await createSession(ids.builder);
    expect(await readImpersonation(session.token)).toBeNull();
    await db().session.deleteMany({ where: { tokenHash: hashToken(session.token) } });
  });

  test("the feature switch blocks starts and reads when unset", async () => {
    const started = await startImpersonation({ actorId: ids.owner, subjectId: ids.builder, reason: REASON });
    if (!started.ok) throw new Error(started.message);
    const enabled = process.env.LOADOUT_IMPERSONATION_ENABLED;
    delete process.env.LOADOUT_IMPERSONATION_ENABLED;
    try {
      expect(await readImpersonation(started.token)).toBeNull();
      expect(await startImpersonation({ actorId: ids.owner, subjectId: ids.builder, reason: REASON })).toMatchObject({ ok: false });
    } finally {
      process.env.LOADOUT_IMPERSONATION_ENABLED = enabled;
    }
    await endImpersonation(started.token);
  });

  test("the banner credential works while open, then end stamps endedAt and audits", async () => {
    const started = await startImpersonation({ actorId: ids.admin, subjectId: ids.builder2, reason: REASON });
    if (!started.ok) throw new Error(started.message);

    const active = await readImpersonation(started.token);
    expect(active?.subject.id).toBe(ids.builder2);
    expect(active?.actor).toEqual({ id: ids.admin, displayName: "Imp admin" });
    expect(await readImpersonation("not-the-token")).toBeNull();

    const endedAt = new Date();
    expect(await endImpersonation(started.token, endedAt)).toBe(true);
    const row = await db().impersonation.findUnique({ where: { id: started.impersonationId } });
    expect(row?.endedAt?.getTime()).toBe(endedAt.getTime());
    expect(await db().session.findUnique({ where: { tokenHash: hashToken(started.token) } })).toBeNull();
    expect(await readImpersonation(started.token)).toBeNull();

    const ends = await audits("impersonation.end", ids.admin);
    expect(ends).toHaveLength(1);
    expect(ends[0]).toMatchObject({ actorId: ids.admin, targetId: ids.builder2 });
    expect(ends[0].after).toMatchObject({ impersonationId: started.impersonationId, subjectId: ids.builder2 });

    // Ending twice is a quiet no-op and writes nothing more.
    expect(await endImpersonation(started.token)).toBe(false);
    expect(await audits("impersonation.end", ids.admin)).toHaveLength(1);
  });

  test("guard rails: yourself, an owner, an admin, a banned account, a missing person", async () => {
    const before = await db().impersonation.count({ where: { actorId: ids.owner } });
    const refusals = [
      { subjectId: ids.owner, reason: /themselves/i },
      { subjectId: ids.owner2, reason: /owner/i },
      { subjectId: ids.admin, reason: /admin/i },
      { subjectId: ids.banned, reason: /banned/i },
    ];
    for (const { subjectId } of refusals) {
      const result = await startImpersonation({ actorId: ids.owner, subjectId, reason: REASON });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.message).toBe(SUBJECT_REFUSAL_MESSAGE);
    }
    // The specific reason lives only in the audit row; the page could only ever show the generic message above.
    const rows = await db().auditEvent.findMany({
      where: { actorId: ids.owner, action: "impersonation.refused", targetId: { in: refusals.map((r) => r.subjectId) } },
    });
    for (const { subjectId, reason } of refusals) {
      expect(rows.find((row) => row.targetId === subjectId)?.reason).toMatch(reason);
    }
    const missing = await startImpersonation({ actorId: ids.owner, subjectId: "no-such-person", reason: REASON });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.message).toMatch(/no account/);
    expect(await db().impersonation.count({ where: { actorId: ids.owner } })).toBe(before);
  });

  test("an admin may not act as another admin either", async () => {
    const result = await startImpersonation({ actorId: ids.admin, subjectId: ids.admin2, reason: REASON });
    expect(result.ok).toBe(false);
  });

  test("a reviewer without the admin marker, and a builder, may not start one", async () => {
    for (const actorId of [ids.reviewer, ids.builder]) {
      const result = await startImpersonation({ actorId, subjectId: ids.builder2, reason: REASON });
      expect(result).toEqual({ ok: false, message: expect.stringMatching(/owner or admin/) });
    }
    expect(await db().impersonation.count({ where: { actorId: { in: [ids.reviewer, ids.builder] } } })).toBe(0);
  });

  test("a reason is required, and nothing is written without one", async () => {
    const before = await db().session.count({ where: { personId: ids.builder } });
    for (const reason of ["", "short", "   ", undefined]) {
      const result = await startImpersonation({ actorId: ids.owner, subjectId: ids.builder, reason });
      expect(result.ok).toBe(false);
    }
    expect(await db().session.count({ where: { personId: ids.builder } })).toBe(before);
  });

  test("a target banned or scheduled for erasure after start stops impersonation reads", async () => {
    const started = await startImpersonation({ actorId: ids.admin, subjectId: ids.builder, reason: REASON });
    if (!started.ok) throw new Error("start failed");
    expect(await readImpersonation(started.token)).not.toBeNull();

    await db().person.update({ where: { id: ids.builder }, data: { bannedAt: new Date() } });
    expect(await readImpersonation(started.token)).toBeNull();
    await db().person.update({ where: { id: ids.builder }, data: { bannedAt: null } });

    await db().erasureRequest.create({
      data: { personId: ids.builder, status: "requested", scheduledFor: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
    });
    expect(await readImpersonation(started.token)).toBeNull();
    await db().erasureRequest.deleteMany({ where: { personId: ids.builder } });
    await endImpersonation(started.token);
  });

  test("starting again closes the staff member's earlier impersonation, so only one is open", async () => {
    const first = await startImpersonation({ actorId: ids.owner, subjectId: ids.builder, reason: REASON });
    const second = await startImpersonation({ actorId: ids.owner, subjectId: ids.builder2, reason: REASON });
    if (!first.ok || !second.ok) throw new Error("start failed");
    expect(await readImpersonation(first.token)).toBeNull();
    expect((await readImpersonation(second.token))?.subject.id).toBe(ids.builder2);
    const open = await db().impersonation.findMany({ where: { actorId: ids.owner, endedAt: null } });
    expect(open.map((row) => row.id)).toEqual([second.impersonationId]);
    await endImpersonation(second.token);
  });

  test("a new erasure request that wins the subject lock prevents a pending start", async () => {
    let pending: ReturnType<typeof startImpersonation> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${ids.builder} FOR UPDATE`;
      pending = startImpersonation({ actorId: ids.owner, subjectId: ids.builder, reason: REASON });
      await settledOrBlocked(pending, 1, blockerPid);
      await tx.erasureRequest.create({
        data: { personId: ids.builder, status: "requested", scheduledFor: new Date(Date.now() + 86_400_000) },
      });
    });
    expect((await pending)?.ok).toBe(false);
    expect(await db().impersonation.count({ where: { actorId: ids.owner, subjectId: ids.builder, endedAt: null } })).toBe(0);
    await db().erasureRequest.deleteMany({ where: { personId: ids.builder } });
  });

  test("concurrent starts leave only one open impersonation for the staff member", async () => {
    await db().impersonation.updateMany({ where: { actorId: ids.owner, endedAt: null }, data: { endedAt: new Date() } });
    let first: ReturnType<typeof startImpersonation> | undefined;
    let second: ReturnType<typeof startImpersonation> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${ids.owner} FOR UPDATE`;
      first = startImpersonation({ actorId: ids.owner, subjectId: ids.builder, reason: REASON });
      await settledOrBlocked(first, 1, blockerPid);
      second = startImpersonation({ actorId: ids.owner, subjectId: ids.builder2, reason: REASON });
      await settledOrBlocked(second, 2, blockerPid);
    });
    const results = await Promise.all([first, second]);
    expect(results.every((result) => result?.ok)).toBe(true);
    expect(await db().impersonation.count({ where: { actorId: ids.owner, endedAt: null } })).toBe(1);
  });

  test("the unique tokenHash index refuses a second row for the same token", async () => {
    const started = await startImpersonation({ actorId: ids.owner, subjectId: ids.builder, reason: REASON });
    if (!started.ok) throw new Error("start failed");
    // Caught by hand: bun's rejects matcher hangs trying to print Prisma's error object.
    let refused = false;
    try {
      await db().impersonation.create({
        data: { actorId: ids.owner, subjectId: ids.builder2, tokenHash: hashToken(started.token), reason: REASON },
      });
    } catch {
      refused = true;
    }
    expect(refused).toBe(true);
    await endImpersonation(started.token);
  });

  test("it stops working when the session lapses, the staff member loses the gate, or the subject is promoted", async () => {
    // Expired credential.
    const lapsed = await startImpersonation({ actorId: ids.owner, subjectId: ids.builder, reason: REASON });
    if (!lapsed.ok) throw new Error("start failed");
    expect(await readImpersonation(lapsed.token, new Date(lapsed.expiresAt.getTime() + 1))).toBeNull();
    // An expired but unclosed impersonation is still closed (and audited) when the banner's End is pressed.
    expect(await endImpersonation(lapsed.token, new Date(lapsed.expiresAt.getTime() + 1))).toBe(true);

    // The admin marker is revoked mid-way.
    const gate = await startImpersonation({ actorId: ids.admin, subjectId: ids.builder, reason: REASON });
    if (!gate.ok) throw new Error("start failed");
    expect(await readImpersonation(gate.token)).not.toBeNull();
    await db().roleGrant.delete({ where: { personId_role: { personId: ids.admin, role: ADMIN_ROLE } } });
    expect(await readImpersonation(gate.token)).toBeNull();
    await db().roleGrant.create({ data: { personId: ids.admin, role: ADMIN_ROLE } });

    // The subject is made an admin after the impersonation began.
    const promoted = await startImpersonation({ actorId: ids.owner, subjectId: ids.builder2, reason: REASON });
    if (!promoted.ok) throw new Error("start failed");
    await db().roleGrant.create({ data: { personId: ids.builder2, role: ADMIN_ROLE } });
    expect(await readImpersonation(promoted.token)).toBeNull();
    await db().roleGrant.delete({ where: { personId_role: { personId: ids.builder2, role: ADMIN_ROLE } } });
  });
});
