import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { decryptPII } from "@/lib/platform/pii-crypto";
import { db } from "../db";
import { manualRefresh, mapProjectNamesInTransaction } from "./data";
import { completeOAuthLink, consumeOAuthAttempt, startOAuthAttempt } from "./oauth-data";
import { HACKATIME_CONSENT_VERSION } from "./oauth";

const RUN = `oauth-${Date.now().toString(36)}`;
const KEY = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
const cryptoEnv = { LOADOUT_PII_KEY: KEY };
let personId = "";
let previousFlag: string | undefined;
const now = new Date("2026-12-08T10:00:00.000Z");

async function linkAs(hackatimeUserId: string, at: Date, who: string = personId) {
  const started = await startOAuthAttempt(who, true, true, at);
  if (!started.ok) throw new Error("OAuth attempt was not created");
  const attemptRow = await db().hackatimeOAuthAttempt.findUnique({
    where: { stateHash: createHash("sha256").update(started.state).digest("hex") },
  });
  if (!attemptRow) throw new Error("OAuth attempt was not persisted");
  const consumed = await consumeOAuthAttempt(started.state, started.nonce, who, at);
  if (!consumed.ok) throw new Error("OAuth attempt was not consumed");
  return completeOAuthLink({
    attemptId: consumed.attempt.id,
    personId: who,
    hackatimeUserId,
    tokens: { accessToken: `access-${hackatimeUserId}`, refreshToken: `refresh-${hackatimeUserId}`, expiresAt: null },
    now: at,
  }, cryptoEnv);
}

describe.skipIf(!process.env.DATABASE_URL)("Hackatime OAuth persistence", () => {
  beforeAll(async () => {
    previousFlag = process.env.HACKATIME_LINK_ENABLED;
    process.env.HACKATIME_LINK_ENABLED = "on";
    const person = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "OAuth test" } });
    personId = person.id;
  });

  afterAll(async () => {
    if (personId) {
      await db().auditEvent.deleteMany({ where: { actorId: personId } });
      await db().person.deleteMany({ where: { id: personId } });
    }
    if (previousFlag === undefined) delete process.env.HACKATIME_LINK_ENABLED;
    else process.env.HACKATIME_LINK_ENABLED = previousFlag;
  });

  test("hashes and consumes consented attempts once, encrypts tokens, replaces relink data", async () => {
    const notConsented = await startOAuthAttempt(personId, false, false, now);
    expect(notConsented).toEqual({ ok: false, code: "consent-required" });

    const first = await startOAuthAttempt(personId, true, true, now);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const firstRow = await db().hackatimeOAuthAttempt.findUnique({
      where: { stateHash: createHash("sha256").update(first.state).digest("hex") },
    });
    expect(firstRow?.stateHash).not.toBe(first.state);
    expect(firstRow?.nonceHash).not.toBe(first.nonce);
    expect(firstRow).toMatchObject({ consentedAt: now, consentVersion: HACKATIME_CONSENT_VERSION, pkceEnabled: true });
    expect(await consumeOAuthAttempt(first.state, "wrong-nonce", personId, now)).toEqual({ ok: false, code: "invalid-state" });
    const consumed = await consumeOAuthAttempt(first.state, first.nonce, personId, now);
    expect(consumed.ok).toBe(true);
    if (!consumed.ok) return;
    expect(await consumeOAuthAttempt(first.state, first.nonce, personId, now)).toEqual({ ok: false, code: "invalid-state" });

    const linked = await completeOAuthLink({
      attemptId: consumed.attempt.id,
      personId,
      hackatimeUserId: "12345",
      tokens: { accessToken: "access-secret", refreshToken: "refresh-secret", expiresAt: new Date("2026-12-08T11:00:00Z") },
      now,
    }, cryptoEnv);
    expect(linked).toEqual({ ok: true, relinked: false });
    const stored = await db().hackatimeLink.findUnique({ where: { personId } });
    expect(stored?.accessTokenEncrypted).toStartWith("enc:v1:");
    expect(stored?.accessTokenEncrypted).not.toContain("access-secret");
    expect(decryptPII(stored?.accessTokenEncrypted, cryptoEnv)).toBe("access-secret");
    expect(stored).toMatchObject({ hackatimeUserId: "12345", consentedAt: now, consentVersion: HACKATIME_CONSENT_VERSION });

    const project = await db().project.create({ data: { ownerId: personId, title: "Mapped project", track: "Tools" }, select: { id: true } });
    await db().hackatimeProject.create({ data: { personId, name: "old-name", totalSeconds: 3600 } });
    await db().hoursDay.create({ data: { personId, hackatimeName: "old-name", day: new Date("2026-12-07T00:00:00Z"), seconds: 3600 } });
    const mapped = await db().$transaction((tx) => mapProjectNamesInTransaction(tx, personId, ["old-name"], project.id));
    expect(mapped).toEqual({ ok: true, mapped: 1 });
    expect((await db().hackatimeProject.findFirst({ where: { personId, name: "old-name" } }))?.projectId).toBe(project.id);

    // A mapping is review evidence: a new project cannot take it from a submitted or approved one.
    const second = await db().project.create({ data: { ownerId: personId, title: "Second project", track: "Tools" }, select: { id: true } });
    for (const held of [{ status: "submitted", approvedMinutes: 0 }, { status: "draft", approvedMinutes: 60 }]) {
      await db().project.update({ where: { id: project.id }, data: held });
      expect(await db().$transaction((tx) => mapProjectNamesInTransaction(tx, personId, ["old-name"], second.id))).toEqual({ ok: false, code: "locked" });
    }
    expect((await db().hackatimeProject.findFirst({ where: { personId, name: "old-name" } }))?.projectId).toBe(project.id);

    // A mapped Hackatime project keeps the account where it is.
    expect(await linkAs("67890", new Date(now.getTime() + 500))).toEqual({ ok: false, code: "other-account" });
    await db().hackatimeProject.updateMany({ where: { personId }, data: { projectId: null } });

    const relinked = await linkAs("67890", new Date(now.getTime() + 1_000));
    expect(relinked).toEqual({ ok: true, relinked: true });
    expect(await db().hackatimeProject.count({ where: { personId } })).toBe(0);
    expect(await db().hoursDay.count({ where: { personId } })).toBe(0);
    await db().hackatimeLink.update({ where: { personId }, data: { lastSyncAt: now } });
    expect(await manualRefresh(personId, new Date(now.getTime() + 60_000))).toMatchObject({ ok: false, code: "rate-limited" });

    await linkAs("24680", new Date(now.getTime() + 120_000));
    const pending = await startOAuthAttempt(personId, true, false, new Date(now.getTime() + 180_000));
    expect(pending.ok).toBe(true);
    const erasedPersonId = personId;
    await db().person.delete({ where: { id: erasedPersonId } });
    personId = "";
    expect(await db().hackatimeLink.findUnique({ where: { personId: erasedPersonId } })).toBeNull();
    expect(await db().hackatimeOAuthAttempt.count({ where: { personId: erasedPersonId } })).toBe(0);
    await db().auditEvent.deleteMany({ where: { actorId: erasedPersonId } });
  });

  test("refuses to link a Hackatime account that another person already holds", async () => {
    const owner = await db().person.create({ data: { email: `${RUN}-owner@example.test`, displayName: "Owner" } });
    const other = await db().person.create({ data: { email: `${RUN}-other@example.test`, displayName: "Other" } });
    try {
      const at = new Date(now.getTime() + 600_000);
      expect(await linkAs("55555", at, owner.id)).toEqual({ ok: true, relinked: false });
      expect(await linkAs("55555", at, other.id)).toEqual({ ok: false, code: "in-use" });
      expect(await db().hackatimeLink.findUnique({ where: { personId: other.id } })).toBeNull();
      expect(await db().hackatimeOAuthAttempt.count({ where: { personId: other.id } })).toBe(0);
      // The holder can still link the same account again.
      expect(await linkAs("55555", new Date(at.getTime() + 1_000), owner.id)).toEqual({ ok: true, relinked: false });
    } finally {
      await db().auditEvent.deleteMany({ where: { actorId: { in: [owner.id, other.id] } } });
      await db().person.deleteMany({ where: { id: { in: [owner.id, other.id] } } });
    }
  });

  test("two refreshes at once: only one claims the ten minute slot", async () => {
    const person = await db().person.create({ data: { email: `${RUN}-refresh@example.test`, displayName: "Refresh" } });
    try {
      const at = new Date(now.getTime() + 900_000);
      expect(await linkAs("77777", at, person.id)).toEqual({ ok: true, relinked: false });
      const later = new Date(at.getTime() + 60 * 60_000);
      const results = await Promise.all([manualRefresh(person.id, later), manualRefresh(person.id, later)]);
      expect(results.filter((r) => !r.ok && r.code === "rate-limited")).toHaveLength(1);
      expect((await db().hackatimeLink.findUnique({ where: { personId: person.id } }))?.lastSyncAt).toEqual(later);
    } finally {
      await db().auditEvent.deleteMany({ where: { actorId: person.id } });
      await db().person.deleteMany({ where: { id: person.id } });
    }
  });
});
