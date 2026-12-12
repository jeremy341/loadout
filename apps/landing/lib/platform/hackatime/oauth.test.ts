import { describe, expect, test } from "bun:test";
import {
  buildAuthorizeUrl,
  codeChallenge,
  exchangeAuthorizationCode,
  exchangeConsentedIdentity,
  fetchVerifiedUserId,
  hackatimeOAuthConfig,
  HACKATIME_CONSENT_VERSION,
  refreshAccessToken,
  type HackatimeOAuthConfig,
} from "./oauth";
import { fetchStub } from "../fetch-stub.test-helper";

const KEY = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
const env = {
  HACKATIME_LINK_ENABLED: "on",
  HACKATIME_OAUTH_CLIENT_ID: "client-id",
  HACKATIME_OAUTH_CLIENT_SECRET: "client-secret",
  HACKATIME_OAUTH_REDIRECT_URI: "https://loadout.test/api/auth/hackatime/callback",
  HACKATIME_OAUTH_AUTHORIZE_URL: "https://provider.test/oauth/authorize",
  HACKATIME_OAUTH_TOKEN_URL: "https://provider.test/oauth/token",
  HACKATIME_OAUTH_USERINFO_URL: "https://provider.test/api/me",
  HACKATIME_OAUTH_USER_ID_FIELD: "account.id",
  HACKATIME_OAUTH_SCOPES: "scope-from-owner",
  LOADOUT_PII_KEY: KEY,
};

const config = hackatimeOAuthConfig(env) as HackatimeOAuthConfig;

describe("Hackatime OAuth configuration", () => {
  test("requires the feature flag, all provider values, and a valid encryption key", () => {
    expect(hackatimeOAuthConfig({ ...env, HACKATIME_LINK_ENABLED: "off" })).toBeNull();
    expect(hackatimeOAuthConfig({ ...env, HACKATIME_OAUTH_USERINFO_URL: "" })).toBeNull();
    expect(hackatimeOAuthConfig({ ...env, HACKATIME_OAUTH_USER_ID_FIELD: "" })).toBeNull();
    expect(hackatimeOAuthConfig({ ...env, HACKATIME_OAUTH_SCOPES: "" })).toBeNull();
    expect(hackatimeOAuthConfig({ ...env, LOADOUT_PII_KEY: "" })).toBeNull();
    expect(hackatimeOAuthConfig({ ...env, LOADOUT_PII_PREVIOUS_KEY: "abcd" })).toBeNull();
    expect(hackatimeOAuthConfig(env)).toMatchObject({
      authorizeUrl: env.HACKATIME_OAUTH_AUTHORIZE_URL,
      tokenUrl: env.HACKATIME_OAUTH_TOKEN_URL,
      userInfoUrl: env.HACKATIME_OAUTH_USERINFO_URL,
      userIdField: "account.id",
      scopes: "scope-from-owner",
      pkce: false,
    });
  });

  test("rejects non-HTTPS provider URLs outside localhost and invalid PKCE settings", () => {
    expect(hackatimeOAuthConfig({ ...env, HACKATIME_OAUTH_TOKEN_URL: "http://provider.test/token" })).toBeNull();
    expect(hackatimeOAuthConfig({ ...env, HACKATIME_OAUTH_PKCE: "sometimes" })).toBeNull();
    expect(hackatimeOAuthConfig({ ...env, HACKATIME_OAUTH_PKCE: "on" })).toMatchObject({ pkce: true });
  });
});

describe("configured authorization requests", () => {
  test("uses the configured authorization endpoint and owner-supplied scope", () => {
    const url = new URL(buildAuthorizeUrl(config, "state-value"));
    expect(url.origin + url.pathname).toBe(env.HACKATIME_OAUTH_AUTHORIZE_URL);
    expect(url.searchParams.get("client_id")).toBe("client-id");
    expect(url.searchParams.get("redirect_uri")).toBe(env.HACKATIME_OAUTH_REDIRECT_URI);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("scope-from-owner");
    expect(url.searchParams.get("state")).toBe("state-value");
    expect(url.searchParams.has("code_challenge")).toBe(false);
  });

  test("uses S256 only when PKCE is enabled", () => {
    const pkceConfig = { ...config, pkce: true };
    const url = new URL(buildAuthorizeUrl(pkceConfig, "state-value", "challenge-value"));
    expect(url.searchParams.get("code_challenge")).toBe("challenge-value");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});

describe("mocked provider exchanges", () => {
  test("exchanges a code through the configured token endpoint", async () => {
    let seen: { url: string; body: URLSearchParams; redirect: RequestRedirect } | null = null;
    const result = await exchangeAuthorizationCode(config, "one-time-code", null, {
      now: new Date("2026-12-08T10:00:00.000Z"),
      fetch: fetchStub(async (url, init) => {
        seen = {
          url: String(url),
          body: new URLSearchParams(String(init?.body ?? "")),
          redirect: init?.redirect as RequestRedirect,
        };
        return Response.json({ access_token: "access-secret", refresh_token: "refresh-secret", expires_in: 3600 });
      }),
    });
    const request = seen as { url: string; body: URLSearchParams; redirect: RequestRedirect } | null;
    expect(result).toEqual({ ok: true, value: { accessToken: "access-secret", refreshToken: "refresh-secret", expiresAt: new Date("2026-12-08T11:00:00.000Z") } });
    expect(request?.url).toBe(env.HACKATIME_OAUTH_TOKEN_URL);
    expect(request?.body.get("grant_type")).toBe("authorization_code");
    expect(request?.body.get("code")).toBe("one-time-code");
    expect(request?.body.get("client_secret")).toBe("client-secret");
    expect(request?.redirect).toBe("error");
  });

  test("sends a verifier only when PKCE is enabled", async () => {
    let seenBody = new URLSearchParams();
    const result = await exchangeAuthorizationCode({ ...config, pkce: true }, "one-time-code", "verifier", {
      fetch: fetchStub(async (_url, init) => {
        seenBody = new URLSearchParams(String(init?.body ?? ""));
        return Response.json({ access_token: "access-secret" });
      }),
    });
    expect(result.ok).toBe(true);
    expect(seenBody.get("code_verifier")).toBe("verifier");
  });

  test("maps provider throttling to a fixed error without reading its body", async () => {
    const result = await refreshAccessToken(config, "refresh-secret", {
      fetch: fetchStub(async () => new Response("secret provider diagnostics", { status: 429 })),
    });
    expect(result).toEqual({ ok: false, code: "rate_limited" });
    expect(JSON.stringify(result)).not.toContain("secret provider diagnostics");
  });

  test("refreshes a per-user token through the configured token endpoint", async () => {
    let body = new URLSearchParams();
    const result = await refreshAccessToken(config, "old-refresh", {
      now: new Date("2026-12-08T10:00:00.000Z"),
      fetch: fetchStub(async (_url, init) => {
        body = new URLSearchParams(String(init?.body ?? ""));
        return Response.json({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 600 });
      }),
    });
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("old-refresh");
    expect(result).toEqual({ ok: true, value: {
      accessToken: "new-access",
      refreshToken: "new-refresh",
      expiresAt: new Date("2026-12-08T10:10:00.000Z"),
    } });
  });

  test("verifies account ownership using the configured user-info URL and ID field", async () => {
    let seen: { url: string; auth: string | null } | null = null;
    const result = await fetchVerifiedUserId(config, "access-secret", {
      fetch: fetchStub(async (url, init) => {
        seen = { url: String(url), auth: new Headers(init?.headers).get("authorization") };
        return Response.json({ account: { id: 12345 } });
      }),
    });
    expect(result).toEqual({ ok: true, value: "12345" });
    expect<unknown>(seen).toEqual({ url: env.HACKATIME_OAUTH_USERINFO_URL, auth: "Bearer access-secret" });
  });

  test("rejects malformed or invalid account identities", async () => {
    const malformed = await fetchVerifiedUserId(config, "access-secret", { fetch: fetchStub(async () => Response.json({})) });
    const invalid = await fetchVerifiedUserId(config, "access-secret", { fetch: fetchStub(async () => Response.json({ account: { id: "../../other" } })) });
    expect(malformed).toEqual({ ok: false, code: "bad_response" });
    expect(invalid).toEqual({ ok: false, code: "bad_response" });
  });

  test("does not contact the provider unless the stored consent is current", async () => {
    let calls = 0;
    const deps = { fetch: fetchStub(async () => { calls += 1; return Response.json({ access_token: "access-secret" }); }) };
    const noConsent = await exchangeConsentedIdentity(config, {
      attempt: { consentedAt: null, consentVersion: null, pkceEnabled: false }, code: "code", verifier: null,
    }, deps);
    const oldConsent = await exchangeConsentedIdentity(config, {
      attempt: { consentedAt: new Date("2026-12-08T09:00:00Z"), consentVersion: `${HACKATIME_CONSENT_VERSION}-old`, pkceEnabled: false },
      code: "code",
      verifier: null,
    }, deps);
    expect(noConsent).toEqual({ ok: false, code: "consent_required" });
    expect(oldConsent).toEqual({ ok: false, code: "consent_required" });
    expect(calls).toBe(0);
  });
});
