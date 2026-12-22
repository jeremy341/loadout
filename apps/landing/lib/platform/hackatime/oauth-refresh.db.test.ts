import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { decryptPII, encryptPII } from "@/lib/platform/pii-crypto";
import { db } from "../db";
import { settledOrBlocked } from "../lock-waits.test-helper";
import { HACKATIME_CONSENT_VERSION } from "./oauth";
import { accessTokenForSync } from "./oauth-data";

// A fake provider, not Hackatime, standing in for the global fetch the refresh uses: it rotates refresh tokens the way the real one is
// expected to. The first refresh is held at the provider until the test lets it finish; the second request uses the token that
// refresh has already replaced.
function rotatingProvider() {
  let current = "R0";
  let calls = 0;
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  let arrived: () => void = () => {};
  const firstArrived = new Promise<void>((resolve) => (arrived = resolve));
  const json = { "Content-Type": "application/json" };
  const fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    const sent = new URLSearchParams(String(init?.body ?? "")).get("refresh_token");
    if (sent !== current) return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 401, headers: json });
    current = "R1";
    arrived();
    await gate;
    return new Response(JSON.stringify({ access_token: "A1", refresh_token: "R1", expires_in: 3600 }), { status: 200, headers: json });
  }) as typeof globalThis.fetch;
  return { fetch, release, firstArrived, calls: () => calls };
}

async function refreshLockHolderPid(personId: string): Promise<number> {
  const key = `hackatime-refresh:${personId}`;
  const rows = await db().$queryRaw<{ pid: number }[]>`
    WITH refresh_lock AS (
      SELECT hashtext(${key})::bigint AS key
    )
    SELECT DISTINCT held_lock.pid
    FROM pg_locks AS held_lock
    CROSS JOIN refresh_lock
    WHERE held_lock.locktype = 'advisory'
      AND held_lock.granted
      AND held_lock.objsubid = 1
      AND held_lock.classid::bigint = ((refresh_lock.key >> 32) & 4294967295)
      AND held_lock.objid::bigint = (refresh_lock.key & 4294967295)`;
  const holder = rows[0];
  if (!holder) throw new Error("Hackatime refresh transaction did not hold its advisory lock");
  return holder.pid;
}

const RUN = `refresh-${Date.now().toString(36)}`;
const KEY = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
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
const previous: Record<string, string | undefined> = {};
let personId = "";

describe.skipIf(!process.env.DATABASE_URL)("Hackatime token refresh under concurrency", () => {
  beforeAll(async () => {
    for (const key of ENV_KEYS) previous[key] = process.env[key];
    Object.assign(process.env, {
      HACKATIME_LINK_ENABLED: "on",
      HACKATIME_OAUTH_CLIENT_ID: "test-client",
      HACKATIME_OAUTH_CLIENT_SECRET: "test-secret",
      HACKATIME_OAUTH_AUTHORIZE_URL: "https://hackatime.example.test/oauth/authorize",
      HACKATIME_OAUTH_TOKEN_URL: "https://hackatime.example.test/oauth/token",
      HACKATIME_OAUTH_USERINFO_URL: "https://hackatime.example.test/api/me",
      HACKATIME_OAUTH_REDIRECT_URI: "https://loadout.example.test/api/auth/hackatime/callback",
      HACKATIME_OAUTH_USER_ID_FIELD: "id",
      HACKATIME_OAUTH_SCOPES: "read",
      HACKATIME_OAUTH_PKCE: "off",
      LOADOUT_PII_KEY: KEY,
    });
    const person = await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Refresh test" }, select: { id: true } });
    personId = person.id;
  });

  afterAll(async () => {
    if (personId) {
      await db().person.deleteMany({ where: { id: personId } });
    }
    for (const key of ENV_KEYS) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });

  test("two syncs that find the same expired token refresh once, and both use the token it stored", async () => {
    const now = new Date();
    const tokenExpiresAt = new Date(now.getTime() - 60_000);
    // Stored once and read back as the same ciphertext: the stored write compares ciphertext, as it does in production.
    const accessTokenEncrypted = encryptPII("A0");
    const refreshTokenEncrypted = encryptPII("R0");
    await db().hackatimeLink.create({
      data: {
        personId,
        hackatimeUserId: "4242",
        accessTokenEncrypted,
        refreshTokenEncrypted,
        tokenExpiresAt,
        consentedAt: now,
        consentVersion: HACKATIME_CONSENT_VERSION,
      },
    });
    const snapshot = { personId, hackatimeUserId: "4242", accessTokenEncrypted, refreshTokenEncrypted, tokenExpiresAt };
    const provider = rotatingProvider();
    const realFetch = globalThis.fetch;
    globalThis.fetch = provider.fetch;
    let results: PromiseSettledResult<string | undefined>[];
    try {
      const first = accessTokenForSync(snapshot, now);
      await provider.firstArrived;
      const second = accessTokenForSync(snapshot, now);
      const blockerPid = await refreshLockHolderPid(personId);
      // Continues once the second request is queued behind the first, or once it has finished (it must not be left waiting on a
      // provider call that will never come back before the first is released).
      await settledOrBlocked(second, 1, blockerPid);
      provider.release();
      results = await Promise.allSettled([first, second]);
    } finally {
      globalThis.fetch = realFetch;
    }

    expect(results).toEqual([
      { status: "fulfilled", value: "A1" },
      { status: "fulfilled", value: "A1" },
    ]);
    expect(provider.calls()).toBe(1);
    const row = await db().hackatimeLink.findUnique({ where: { personId }, select: { accessTokenEncrypted: true, refreshTokenEncrypted: true, lastError: true } });
    expect(decryptPII(row?.accessTokenEncrypted ?? null)).toBe("A1");
    expect(decryptPII(row?.refreshTokenEncrypted ?? null)).toBe("R1");
    expect(row?.lastError).toBeNull();
  });
});
