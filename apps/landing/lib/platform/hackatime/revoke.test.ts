import { describe, expect, test } from "bun:test";
import { encryptPII } from "@/reviewer-dash/lib/crypto";
import { fetchStub } from "../fetch-stub.test-helper";
import { hackatimeRevokeUrl, revokeToken, type HackatimeOAuthConfig } from "./oauth";
import { revokeStoredHackatimeGrant } from "./oauth-data";

// Erasure revokes the Hackatime grant upstream (RFC 7009) when the link is configured and the owner has set a revocation endpoint.
// Hackatime linking is not live yet: with the link switched off, or no endpoint set, nothing is sent anywhere.
const KEY = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
const env = {
  HACKATIME_LINK_ENABLED: "on",
  HACKATIME_OAUTH_CLIENT_ID: "client-id",
  HACKATIME_OAUTH_CLIENT_SECRET: "client-secret",
  HACKATIME_OAUTH_REDIRECT_URI: "https://loadout.test/api/auth/hackatime/callback",
  HACKATIME_OAUTH_AUTHORIZE_URL: "https://provider.test/oauth/authorize",
  HACKATIME_OAUTH_TOKEN_URL: "https://provider.test/oauth/token",
  HACKATIME_OAUTH_USERINFO_URL: "https://provider.test/api/me",
  HACKATIME_OAUTH_USER_ID_FIELD: "id",
  HACKATIME_OAUTH_SCOPES: "read",
  HACKATIME_OAUTH_REVOKE_URL: "https://provider.test/oauth/revoke",
  LOADOUT_PII_KEY: KEY,
};
const config = { clientId: "client-id", clientSecret: "client-secret" } as HackatimeOAuthConfig;

type Sent = { url: string; body: URLSearchParams };
function recorder(status = 200) {
  const sent: Sent[] = [];
  const fetch = fetchStub(async (input, init) => {
    sent.push({ url: String(input), body: new URLSearchParams(String(init?.body)) });
    return new Response("", { status });
  });
  return { sent, fetch };
}

describe("hackatimeRevokeUrl", () => {
  test("is optional and must be a safe HTTPS endpoint", () => {
    expect(hackatimeRevokeUrl(env)).toBe("https://provider.test/oauth/revoke");
    expect(hackatimeRevokeUrl({ ...env, HACKATIME_OAUTH_REVOKE_URL: "" })).toBeNull();
    expect(hackatimeRevokeUrl({ ...env, HACKATIME_OAUTH_REVOKE_URL: "http://provider.test/revoke" })).toBeNull();
  });
});

describe("revokeToken", () => {
  test("posts the token, its hint and the client credentials", async () => {
    const { sent, fetch } = recorder();
    expect(await revokeToken(config, "https://provider.test/oauth/revoke", "refresh-1", "refresh_token", { fetch })).toEqual({ ok: true, value: true });
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://provider.test/oauth/revoke");
    expect(Object.fromEntries(sent[0].body)).toEqual({
      token: "refresh-1",
      token_type_hint: "refresh_token",
      client_id: "client-id",
      client_secret: "client-secret",
    });
  });

  test("reports a refusal or a network failure without throwing", async () => {
    expect(await revokeToken(config, "https://provider.test/oauth/revoke", "t", "access_token", { fetch: recorder(503).fetch })).toEqual({ ok: false, code: "upstream_error" });
    const failing = fetchStub(async () => { throw new TypeError("offline"); });
    expect(await revokeToken(config, "https://provider.test/oauth/revoke", "t", "access_token", { fetch: failing })).toEqual({ ok: false, code: "network" });
  });
});

describe("revokeStoredHackatimeGrant", () => {
  const stored = { accessTokenEncrypted: encryptPII("access-1", env), refreshTokenEncrypted: encryptPII("refresh-1", env) };

  test("revokes the refresh token and the access token when linking is configured", async () => {
    const { sent, fetch } = recorder();
    expect(await revokeStoredHackatimeGrant(stored, { env, fetch })).toBe("revoked");
    expect(sent.map((call) => [call.body.get("token"), call.body.get("token_type_hint")])).toEqual([
      ["refresh-1", "refresh_token"],
      ["access-1", "access_token"],
    ]);
  });

  test("sends nothing while Hackatime linking is off or no revocation endpoint is set", async () => {
    const { sent, fetch } = recorder();
    expect(await revokeStoredHackatimeGrant(stored, { env: { ...env, HACKATIME_LINK_ENABLED: "" }, fetch })).toBe("not-configured");
    expect(await revokeStoredHackatimeGrant(stored, { env: { ...env, HACKATIME_OAUTH_REVOKE_URL: "" }, fetch })).toBe("not-configured");
    expect(sent).toEqual([]);
  });

  test("a link with no stored token needs nothing", async () => {
    const { sent, fetch } = recorder();
    expect(await revokeStoredHackatimeGrant({ accessTokenEncrypted: null, refreshTokenEncrypted: null }, { env, fetch })).toBe("no-token");
    expect(sent).toEqual([]);
  });

  test("an upstream failure is reported, not thrown", async () => {
    expect(await revokeStoredHackatimeGrant(stored, { env, fetch: recorder(500).fetch })).toBe("failed");
  });
});
