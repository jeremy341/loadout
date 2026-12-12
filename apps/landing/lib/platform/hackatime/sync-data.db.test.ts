import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { decryptPIIWithRotation, encryptPII } from "@/reviewer-dash/lib/crypto";
import { db } from "../db";
import { syncPerson } from "./data";
import { HACKATIME_CONSENT_VERSION } from "./oauth";

const RUN = `sync-${Date.now().toString(36)}`;
const KEY = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
const cryptoEnv = { LOADOUT_PII_KEY: KEY };
const now = new Date("2026-12-08T10:00:00.000Z");
const spanStart = Date.UTC(2026, 11, 7, 9) / 1000;
const ENV_KEYS = [
  "HACKATIME_LINK_ENABLED",
  "HACKATIME_OAUTH_CLIENT_ID",
  "HACKATIME_OAUTH_CLIENT_SECRET",
  "HACKATIME_OAUTH_AUTHORIZE_URL",
  "HACKATIME_OAUTH_TOKEN_URL",
  "HACKATIME_OAUTH_USERINFO_URL",
  "HACKATIME_OAUTH_REDIRECT_URI",
  "HACKATIME_OAUTH_USER_ID_FIELD",
  "HACKATIME_OAUTH_SCOPES",
  "HACKATIME_OAUTH_PKCE",
  "LOADOUT_PII_KEY",
] as const;
const previousEnv: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;
let personId = "";

// The account the link points at changes while the sync is fetching, as a relink does: the old account's rows are removed and the
// link moves to the new account, under the Person row lock.
async function relinkDuringFetch(): Promise<void> {
  await db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "id" = ${personId} FOR UPDATE`;
    await tx.hoursDay.deleteMany({ where: { personId } });
    await tx.hackatimeProject.deleteMany({ where: { personId } });
    await tx.hackatimeLink.update({
      where: { personId },
      data: { hackatimeUserId: "222", accessTokenEncrypted: encryptPII("access-222", cryptoEnv) },
    });
  });
}

let relinkOnStats = false;
let relinkOnRefresh = false;

function setTestEnv(): void {
  for (const key of ENV_KEYS) previousEnv[key] = process.env[key];
  Object.assign(process.env, {
    HACKATIME_LINK_ENABLED: "on",
    HACKATIME_OAUTH_CLIENT_ID: "audit-client",
    HACKATIME_OAUTH_CLIENT_SECRET: "audit-secret",
    HACKATIME_OAUTH_AUTHORIZE_URL: "https://hackatime.example.test/oauth/authorize",
    HACKATIME_OAUTH_TOKEN_URL: "https://hackatime.example.test/oauth/token",
    HACKATIME_OAUTH_USERINFO_URL: "https://hackatime.example.test/api/userinfo",
    HACKATIME_OAUTH_REDIRECT_URI: "https://loadout.example.test/api/auth/hackatime/callback",
    HACKATIME_OAUTH_USER_ID_FIELD: "id",
    HACKATIME_OAUTH_SCOPES: "read",
    HACKATIME_OAUTH_PKCE: "on",
    LOADOUT_PII_KEY: KEY,
  });
}

function restoreKey(key: string): void {
  if (previousEnv[key] === undefined) delete process.env[key];
  else process.env[key] = previousEnv[key];
}

function restoreEnv(): void {
  for (const key of ENV_KEYS) restoreKey(key);
}

async function removePerson(): Promise<void> {
  if (!personId) return;
  await db().auditEvent.deleteMany({ where: { actorId: personId } });
  await db().person.deleteMany({ where: { id: personId } });
}

async function tokenResponse(): Promise<Response> {
  if (relinkOnRefresh) await relinkDuringFetch();
  return Response.json({ access_token: "access-111-new", refresh_token: "refresh-111-new", expires_in: 3600, token_type: "bearer" });
}

async function statsResponse(): Promise<Response> {
  if (relinkOnStats) await relinkDuringFetch();
  return Response.json({ data: { projects: [{ name: "alpha", total_seconds: 3600 }] } });
}

// A stand-in for the Hackatime API: token refresh, project stats and heartbeat spans.
async function fakeHackatime(input: string | URL | Request): Promise<Response> {
  const url = String(input);
  if (url.includes("/oauth/token")) return tokenResponse();
  if (url.includes("/stats?")) return statsResponse();
  if (url.includes("/heartbeats/spans")) return Response.json({ spans: [{ start_time: spanStart, end_time: spanStart + 3600 }] });
  return new Response("not found", { status: 404 });
}

describe.skipIf(!process.env.DATABASE_URL)("Hackatime sync with a link that changes mid-fetch", () => {
  beforeAll(async () => {
    setTestEnv();
    globalThis.fetch = fakeHackatime as typeof fetch;
    const person = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Audit sync" }, select: { id: true } });
    personId = person.id;
    await db().hackatimeLink.create({
      data: {
        personId,
        hackatimeUserId: "111",
        accessTokenEncrypted: encryptPII("access-111", cryptoEnv),
        tokenExpiresAt: new Date("2099-01-01T00:00:00Z"),
        consentedAt: now,
        consentVersion: HACKATIME_CONSENT_VERSION,
      },
    });
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    restoreEnv();
    await removePerson();
  });

  test("a sync with no relink writes the window", async () => {
    const result = await syncPerson(personId, now);
    expect(result).toMatchObject({ ok: true, days: 1 });
    expect(await db().hoursDay.count({ where: { personId, hackatimeName: "alpha" } })).toBe(1);
  });

  test("a relink during the fetch keeps the old account's hours out of the new link", async () => {
    await db().hoursDay.deleteMany({ where: { personId } });
    await db().hackatimeProject.deleteMany({ where: { personId } });
    relinkOnStats = true;
    const result = await syncPerson(personId, new Date(now.getTime() + 60_000));
    relinkOnStats = false;
    expect(result.ok).toBe(false);
    expect(await db().hoursDay.count({ where: { personId } })).toBe(0);
    expect(await db().hackatimeProject.count({ where: { personId } })).toBe(0);
    expect((await db().hackatimeLink.findUnique({ where: { personId }, select: { hackatimeUserId: true } }))?.hackatimeUserId).toBe("222");
  });

  test("a relink during a token refresh keeps the new account's tokens", async () => {
    await db().hackatimeLink.update({
      where: { personId },
      data: {
        hackatimeUserId: "111",
        accessTokenEncrypted: encryptPII("access-111", cryptoEnv),
        refreshTokenEncrypted: encryptPII("refresh-111", cryptoEnv),
        tokenExpiresAt: new Date(now.getTime() - 3_600_000),
      },
    });
    relinkOnRefresh = true;
    const result = await syncPerson(personId, new Date(now.getTime() + 120_000));
    relinkOnRefresh = false;
    expect(result.ok).toBe(false);
    const link = await db().hackatimeLink.findUnique({ where: { personId }, select: { accessTokenEncrypted: true } });
    expect(decryptPIIWithRotation(link?.accessTokenEncrypted).value).toBe("access-222");
  });
});
