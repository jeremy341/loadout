// A sync that runs while two Hackatime projects are being mapped to one LOADOUT project still counts an overlapping day once.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { encryptPII } from "@/lib/platform/pii-crypto";
import { db } from "../db";
import { settledOrBlocked, transactionBackendPid } from "../lock-waits.test-helper";
import { mapProjectNamesInTransaction, syncPerson } from "./data";
import { totalSeconds } from "./hours";
import { HACKATIME_CONSENT_VERSION } from "./oauth";

const RUN = `map-race-${Date.now().toString(36)}`;
const KEY = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
const now = new Date("2026-12-08T10:00:00.000Z");
const spanStart = Date.UTC(2026, 11, 7, 9) / 1000;
const ENV = {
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
};
const previousEnv = Object.fromEntries(Object.keys(ENV).map((key) => [key, process.env[key]]));
const realFetch = globalThis.fetch;
let personId = "";

async function fakeHackatime(input: string | URL | Request): Promise<Response> {
  const url = String(input);
  if (url.includes("/stats?")) return Response.json({ data: { projects: [{ name: "app", total_seconds: 3600 }, { name: "firmware", total_seconds: 3600 }] } });
  if (url.includes("/heartbeats/spans")) return Response.json({ spans: [{ start_time: spanStart, end_time: spanStart + 3600 }] });
  return new Response("not found", { status: 404 });
}

describe.skipIf(!process.env.DATABASE_URL)("a Hackatime sync during a project mapping", () => {
  beforeAll(async () => {
    Object.assign(process.env, ENV);
    globalThis.fetch = fakeHackatime as typeof fetch;
    personId = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Race" }, select: { id: true } })).id;
    await db().hackatimeLink.create({
      data: {
        personId,
        hackatimeUserId: RUN,
        accessTokenEncrypted: encryptPII("access", { LOADOUT_PII_KEY: KEY }),
        tokenExpiresAt: new Date("2099-01-01T00:00:00Z"),
        consentedAt: now,
        consentVersion: HACKATIME_CONSENT_VERSION,
      },
    });
    for (const name of ["app", "firmware"]) await db().hackatimeProject.create({ data: { personId, name } });
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    for (const [key, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    if (personId) {
      await db().auditEvent.deleteMany({ where: { actorId: personId } });
      await db().person.deleteMany({ where: { id: personId } });
    }
  });

  test("the sync waits for the mapping and counts the shared hour once", async () => {
    let pending: ReturnType<typeof syncPerson> | undefined;
    await db().$transaction(async (tx) => {
      const blockerPid = await transactionBackendPid(tx);
      // As createProject does it: the project and its mappings in one transaction.
      const project = await tx.project.create({ data: { ownerId: personId, title: "Rover", track: "Tools" }, select: { id: true } });
      expect(await mapProjectNamesInTransaction(tx, personId, ["app", "firmware"], project.id)).toEqual({ ok: true, mapped: 2 });
      pending = syncPerson(personId, now);
      await settledOrBlocked(pending, 1, blockerPid);
    }, { timeout: 15_000 });
    expect(await pending).toMatchObject({ ok: true });
    expect(await totalSeconds(personId)).toBe(3600);
  }, 30_000);
});
