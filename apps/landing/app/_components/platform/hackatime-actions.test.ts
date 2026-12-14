import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realDb from "@/lib/platform/db";
import * as realData from "@/lib/platform/hackatime/data";
import * as realOAuth from "@/lib/platform/hackatime/oauth";
import * as realOAuthData from "@/lib/platform/hackatime/oauth-data";
import * as realRateLimit from "@/lib/platform/rate-limit-db";
import * as realSession from "@/lib/platform/session";

// Impersonation is read-only (lib/platform/session.ts canWriteAsViewer): a staff member acting as a builder must not refresh,
// unlink or re-link that builder's Hackatime account. The real canWriteAsViewer runs here; only the viewer and the writes are fake.
type TestViewer = { id: string; impersonation?: { id: string; actorId: string; actorName: string } };
let viewer: TestViewer | null = null;
const calls: string[] = [];
const unlinkActors: string[] = [];

mock.module("@/lib/platform/session", () => ({ ...realSession, readViewer: async () => viewer }));
mock.module("@/lib/platform/db", () => ({ ...realDb, databaseConfigured: () => true }));
mock.module("next/cache", () => ({ revalidatePath: () => undefined }));
mock.module("@/lib/platform/hackatime/data", () => ({
  ...realData,
  manualRefresh: async () => {
    calls.push("refresh");
    return { ok: true, days: 0, flagged: 0 };
  },
  unlinkHackatime: async (personId: string, actorId: string = personId) => {
    calls.push("unlink");
    unlinkActors.push(actorId);
    return { ok: true };
  },
  syncPerson: async () => {
    calls.push("sync");
    return { ok: true, days: 0, flagged: 0 };
  },
}));
const config = {
  clientId: "client",
  clientSecret: "secret",
  authorizeUrl: "https://hackatime.example.test/oauth/authorize",
  tokenUrl: "https://hackatime.example.test/oauth/token",
  userinfoUrl: "https://hackatime.example.test/api/userinfo",
  redirectUri: "https://loadout.example.test/api/auth/hackatime/callback",
  userIdField: "id",
  scopes: "read",
  pkce: false,
};
mock.module("@/lib/platform/hackatime/oauth", () => ({
  ...realOAuth,
  hackatimeLinkEnabled: () => true,
  hackatimeOAuthConfig: () => config,
  exchangeConsentedIdentity: async () => ({ ok: true, value: { hackatimeUserId: "123", tokens: {} } }),
}));
mock.module("@/lib/platform/hackatime/oauth-data", () => ({
  ...realOAuthData,
  startOAuthAttempt: async () => {
    calls.push("start");
    return { ok: true, state: "state", nonce: "nonce", expiresAt: new Date(Date.now() + 60_000) };
  },
  consumeOAuthAttempt: async () => {
    calls.push("consume");
    return { ok: true, attempt: { id: "attempt" } };
  },
  deleteOAuthAttempt: async () => undefined,
  completeOAuthLink: async () => {
    calls.push("link");
    return { ok: true };
  },
}));
mock.module("@/lib/platform/rate-limit-db", () => ({ ...realRateLimit, checkLimit: async () => ({ ok: true, limit: 10, remaining: 9, resetAt: new Date() }) }));

const { refreshHackatimeAction, unlinkHackatimeAction } = await import("./hackatime-actions");
const { POST: start } = await import("@/app/api/auth/hackatime/start/route");
const { GET: callback } = await import("@/app/api/auth/hackatime/callback/route");

const writesBefore = process.env.LOADOUT_IMPERSONATION_WRITES;
afterAll(() => {
  if (writesBefore === undefined) delete process.env.LOADOUT_IMPERSONATION_WRITES;
  else process.env.LOADOUT_IMPERSONATION_WRITES = writesBefore;
  mock.module("@/lib/platform/session", () => realSession);
  mock.module("@/lib/platform/db", () => realDb);
  mock.module("@/lib/platform/hackatime/data", () => realData);
  mock.module("@/lib/platform/hackatime/oauth", () => realOAuth);
  mock.module("@/lib/platform/hackatime/oauth-data", () => realOAuthData);
  mock.module("@/lib/platform/rate-limit-db", () => realRateLimit);
  mock.restore();
});

const builder: TestViewer = { id: "builder" };
const impersonated: TestViewer = { id: "builder", impersonation: { id: "imp", actorId: "staff", actorName: "Staff" } };

function startRequest(): Request {
  return new Request("https://loadout.example.test/api/auth/hackatime/start", {
    method: "POST",
    headers: { origin: "https://loadout.example.test", "content-type": "application/json" },
    body: JSON.stringify({ consented: true }),
  });
}

function callbackRequest(): Request {
  return new Request("https://loadout.example.test/api/auth/hackatime/callback?state=state&code=code", {
    headers: { cookie: "loadout_hackatime_nonce=nonce" },
  });
}

describe("Hackatime writes during an impersonation", () => {
  beforeEach(() => {
    delete process.env.LOADOUT_IMPERSONATION_WRITES;
    calls.length = 0;
    unlinkActors.length = 0;
  });

  test("the builder can refresh and unlink their own link", async () => {
    viewer = builder;
    expect(await refreshHackatimeAction()).toEqual({ ok: true });
    expect(await unlinkHackatimeAction()).toEqual({ ok: true });
    expect(calls).toEqual(["refresh", "unlink"]);
    expect(unlinkActors).toEqual(["builder"]);
  });

  test("an impersonating staff member cannot refresh or unlink", async () => {
    viewer = impersonated;
    expect(await refreshHackatimeAction()).toEqual({ ok: false, code: "read-only" });
    expect(await unlinkHackatimeAction()).toEqual({ ok: false, code: "read-only" });
    expect(calls).toEqual([]);
  });

  test("an impersonating staff member cannot start a Hackatime link", async () => {
    viewer = impersonated;
    const response = await start(startRequest());
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "read_only" });
    expect(calls).toEqual([]);
  });

  test("an impersonating staff member cannot complete a Hackatime link", async () => {
    viewer = impersonated;
    const response = await callback(callbackRequest());
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("hackatime=read-only");
    expect(calls).toEqual([]);
  });

  test("the builder's own start and callback still run", async () => {
    viewer = builder;
    expect((await start(startRequest())).status).toBe(200);
    const response = await callback(callbackRequest());
    expect(response.headers.get("location")).toContain("hackatime=connected");
    expect(calls).toEqual(["start", "consume", "link", "sync"]);
  });

  test("with impersonation writes switched on, the unlink audit row names the staff member", async () => {
    process.env.LOADOUT_IMPERSONATION_WRITES = "1";
    viewer = impersonated;
    expect(await unlinkHackatimeAction()).toEqual({ ok: true });
    expect(unlinkActors).toEqual(["staff"]);
  });
});
