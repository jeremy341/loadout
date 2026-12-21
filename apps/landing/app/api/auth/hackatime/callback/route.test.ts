import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realDb from "@/lib/platform/db";
import * as realData from "@/lib/platform/hackatime/data";
import * as realOAuth from "@/lib/platform/hackatime/oauth";
import * as realOAuthData from "@/lib/platform/hackatime/oauth-data";
import * as realSession from "@/lib/platform/session";

type Link = { ok: true; relinked: boolean } | { ok: false; code: string };
let consume: () => Promise<unknown> = async () => ({ ok: true, attempt: { id: "attempt" } });
let link: () => Promise<Link> = async () => ({ ok: true, relinked: false });
const deleted: string[] = [];

mock.module("@/lib/platform/session", () => ({ ...realSession, readViewer: async () => ({ id: "builder" }) }));
mock.module("@/lib/platform/db", () => ({ ...realDb, databaseConfigured: () => true }));
mock.module("@/lib/platform/hackatime/data", () => ({ ...realData, syncPerson: async () => ({ ok: true, days: 0, flagged: 0 }) }));
mock.module("@/lib/platform/hackatime/oauth", () => ({
  ...realOAuth,
  hackatimeOAuthConfig: () => ({ redirectUri: "https://loadout.example.test/api/auth/hackatime/callback" }),
  exchangeConsentedIdentity: async () => ({ ok: true, value: { hackatimeUserId: "123", tokens: {} } }),
}));
mock.module("@/lib/platform/hackatime/oauth-data", () => ({
  ...realOAuthData,
  consumeOAuthAttempt: () => consume(),
  deleteOAuthAttempt: async (id: string) => {
    deleted.push(id);
  },
  completeOAuthLink: () => link(),
}));
afterAll(() => {
  mock.module("@/lib/platform/session", () => realSession);
  mock.module("@/lib/platform/db", () => realDb);
  mock.module("@/lib/platform/hackatime/data", () => realData);
  mock.module("@/lib/platform/hackatime/oauth", () => realOAuth);
  mock.module("@/lib/platform/hackatime/oauth-data", () => realOAuthData);
  mock.restore();
});

const { GET } = await import("./route");

function request(): Request {
  return new Request("https://loadout.example.test/api/auth/hackatime/callback?state=state&code=code", {
    headers: { cookie: `${realOAuth.HACKATIME_NONCE_COOKIE}=nonce; ${realOAuth.HACKATIME_PKCE_COOKIE}=verifier` },
  });
}

function clearsCookies(response: Response) {
  const cookies = response.headers.getSetCookie();
  for (const name of [realOAuth.HACKATIME_NONCE_COOKIE, realOAuth.HACKATIME_PKCE_COOKIE]) {
    expect(cookies.some((c) => c.startsWith(`${name}=;`))).toBe(true);
  }
}

describe("Hackatime callback", () => {
  beforeEach(() => {
    deleted.length = 0;
    consume = async () => ({ ok: true, attempt: { id: "attempt" } });
    link = async () => ({ ok: true, relinked: false });
  });

  test("a database error redirects with server-error and clears the nonce and PKCE cookies", async () => {
    consume = async () => {
      throw new Error("database down");
    };
    const response = await GET(request());
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("hackatime=server-error");
    clearsCookies(response);
  });

  test("a Hackatime account already linked to someone else redirects with in-use", async () => {
    link = async () => ({ ok: false, code: "in-use" });
    const response = await GET(request());
    expect(response.headers.get("location")).toContain("hackatime=in-use");
    expect(deleted).toEqual(["attempt"]);
    clearsCookies(response);
  });
});
