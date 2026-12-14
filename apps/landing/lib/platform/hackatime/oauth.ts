import { createHash } from "node:crypto";
import { piiKey } from "@/reviewer-dash/lib/crypto";
import { isValidHackatimeUserId } from "./api";

type Env = Record<string, string | undefined>;

export type HackatimeOAuthConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  authorizeUrl: string;
  tokenUrl: string;
  userInfoUrl: string;
  userIdField: string;
  scopes: string;
  pkce: boolean;
};

export type OAuthTokens = { accessToken: string; refreshToken: string | null; expiresAt: Date | null };
export type OAuthErrorCode = "unauthorized" | "rate_limited" | "upstream_error" | "bad_response" | "network" | "timeout";
export type OAuthResult<T> = { ok: true; value: T } | { ok: false; code: OAuthErrorCode };
export type ProviderDeps = { fetch?: typeof fetch; now?: Date; timeoutMs?: number };
export type OAuthConsentAttempt = { consentedAt: Date | null; consentVersion: string | null; pkceEnabled: boolean };
export type VerifiedOAuthIdentity = { tokens: OAuthTokens; hackatimeUserId: string };

export const HACKATIME_CONSENT_VERSION = "2026-12-08";
export const HACKATIME_NONCE_COOKIE = "loadout_hackatime_nonce";
export const HACKATIME_PKCE_COOKIE = "loadout_hackatime_pkce";
const OAUTH_TIMEOUT_MS = 10_000;
const TOKEN_MAX_LENGTH = 16_384;
const SCOPE_MAX_LENGTH = 1_000;
const ID_FIELD_PATTERN = /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function hackatimeLinkEnabled(env: Env = process.env): boolean {
  return env.HACKATIME_LINK_ENABLED?.trim() === "on";
}

function safeEndpoint(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    const localHttp = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
    if ((!localHttp && url.protocol !== "https:") || url.username || url.password || url.hash) return null;
    return url.toString();
  } catch {
    return null;
  }
}

// The provider's token revocation endpoint (RFC 7009), used when an account is erased. Optional: unset, nothing is revoked upstream
// and the erasure still deletes the stored tokens. It is only read while the link itself is configured (hackatimeOAuthConfig).
export function hackatimeRevokeUrl(env: Env = process.env): string | null {
  return safeEndpoint(env.HACKATIME_OAUTH_REVOKE_URL);
}

function safeRedirect(value: string | undefined): string | null {
  const uri = safeEndpoint(value);
  if (!uri) return null;
  const url = new URL(uri);
  return url.pathname === "/api/auth/hackatime/callback" ? uri : null;
}

function validPkce(value: string | undefined): boolean | null {
  const option = value?.trim().toLowerCase() ?? "";
  if (!option || option === "off") return false;
  return option === "on" ? true : null;
}

export function hackatimeOAuthConfig(env: Env = process.env): HackatimeOAuthConfig | null {
  if (!hackatimeLinkEnabled(env)) return null;
  const clientId = env.HACKATIME_OAUTH_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.HACKATIME_OAUTH_CLIENT_SECRET?.trim() ?? "";
  const authorizeUrl = safeEndpoint(env.HACKATIME_OAUTH_AUTHORIZE_URL);
  const tokenUrl = safeEndpoint(env.HACKATIME_OAUTH_TOKEN_URL);
  const userInfoUrl = safeEndpoint(env.HACKATIME_OAUTH_USERINFO_URL);
  const redirectUri = safeRedirect(env.HACKATIME_OAUTH_REDIRECT_URI);
  const userIdField = env.HACKATIME_OAUTH_USER_ID_FIELD?.trim() ?? "";
  const scopes = env.HACKATIME_OAUTH_SCOPES?.trim() ?? "";
  const pkce = validPkce(env.HACKATIME_OAUTH_PKCE);
  if (
    !clientId || clientId.length > 500 || !clientSecret || clientSecret.length > 500 || !authorizeUrl || !tokenUrl ||
    !userInfoUrl || !redirectUri || !ID_FIELD_PATTERN.test(userIdField) || !scopes || scopes.length > SCOPE_MAX_LENGTH ||
    /[\u0000-\u001f\u007f]/.test(scopes) || pkce === null
  ) return null;
  try {
    piiKey(env);
    const previousKey = env.LOADOUT_PII_PREVIOUS_KEY?.trim();
    if (previousKey) piiKey({ LOADOUT_PII_KEY: previousKey });
  } catch {
    return null;
  }
  return { clientId, clientSecret, redirectUri, authorizeUrl, tokenUrl, userInfoUrl, userIdField, scopes, pkce };
}

export function codeChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function buildAuthorizeUrl(config: HackatimeOAuthConfig, state: string, challenge?: string): string {
  if (!state || state.length > 200 || (config.pkce && !challenge)) throw new Error("invalid_authorization_attempt");
  const url = new URL(config.authorizeUrl);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", config.scopes);
  url.searchParams.set("state", state);
  if (config.pkce && challenge) {
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
  }
  return url.toString();
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function responseError(status: number): OAuthErrorCode {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "upstream_error";
  return "bad_response";
}

async function requestJson(url: string, init: RequestInit, deps: ProviderDeps): Promise<OAuthResult<unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? OAUTH_TIMEOUT_MS);
  try {
    let response: Response;
    try {
      response = await (deps.fetch ?? fetch)(url, { ...init, signal: controller.signal, redirect: "error", cache: "no-store" });
    } catch (error) {
      const name = (error as { name?: unknown })?.name;
      return { ok: false, code: name === "AbortError" || controller.signal.aborted ? "timeout" : "network" };
    }
    if (!response.ok) return { ok: false, code: responseError(response.status) };
    try {
      return { ok: true, value: await response.json() };
    } catch {
      return { ok: false, code: controller.signal.aborted ? "timeout" : "bad_response" };
    }
  } finally {
    clearTimeout(timer);
  }
}

function parseTokenResponse(body: unknown, now: Date): OAuthResult<OAuthTokens> {
  const json = asRecord(body);
  const accessToken = json?.access_token;
  const refreshToken = json?.refresh_token;
  const expiresIn = json?.expires_in;
  if (
    typeof accessToken !== "string" || !accessToken.trim() || accessToken.length > TOKEN_MAX_LENGTH ||
    (refreshToken !== undefined && refreshToken !== null && (typeof refreshToken !== "string" || !refreshToken.trim() || refreshToken.length > TOKEN_MAX_LENGTH))
  ) return { ok: false, code: "bad_response" };
  if (expiresIn !== undefined && (typeof expiresIn !== "number" || !Number.isFinite(expiresIn) || expiresIn <= 0 || expiresIn > 31_536_000)) {
    return { ok: false, code: "bad_response" };
  }
  return {
    ok: true,
    value: {
      accessToken: accessToken.trim(),
      refreshToken: typeof refreshToken === "string" ? refreshToken.trim() : null,
      expiresAt: typeof expiresIn === "number" ? new Date(now.getTime() + expiresIn * 1000) : null,
    },
  };
}

async function tokenRequest(config: HackatimeOAuthConfig, form: URLSearchParams, deps: ProviderDeps): Promise<OAuthResult<OAuthTokens>> {
  const result = await requestJson(config.tokenUrl, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  }, deps);
  return result.ok ? parseTokenResponse(result.value, deps.now ?? new Date()) : result;
}

export async function exchangeAuthorizationCode(
  config: HackatimeOAuthConfig,
  code: string,
  verifier: string | null,
  deps: ProviderDeps = {},
): Promise<OAuthResult<OAuthTokens>> {
  if (!code.trim() || code.length > 2_000 || (config.pkce && (!verifier || verifier.length > 200))) {
    return { ok: false, code: "bad_response" };
  }
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    code,
  });
  if (config.pkce && verifier) form.set("code_verifier", verifier);
  return tokenRequest(config, form, deps);
}

export async function refreshAccessToken(
  config: HackatimeOAuthConfig,
  refreshToken: string,
  deps: ProviderDeps = {},
): Promise<OAuthResult<OAuthTokens>> {
  if (!refreshToken.trim() || refreshToken.length > TOKEN_MAX_LENGTH) return { ok: false, code: "bad_response" };
  return tokenRequest(config, new URLSearchParams({
    grant_type: "refresh_token",
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: refreshToken,
  }), deps);
}

function fieldValue(record: Record<string, unknown>, path: string): unknown {
  let value: unknown = record;
  for (const part of path.split(".")) {
    const current = asRecord(value);
    if (!current) return undefined;
    value = current[part];
  }
  return value;
}

function parseUserId(body: unknown, field: string): string | null {
  const root = asRecord(body);
  if (!root) return null;
  const raw = fieldValue(root, field);
  const value = typeof raw === "string" ? raw.trim() : typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0 ? String(raw) : "";
  return isValidHackatimeUserId(value) ? value : null;
}

export async function fetchVerifiedUserId(
  config: HackatimeOAuthConfig,
  accessToken: string,
  deps: ProviderDeps = {},
): Promise<OAuthResult<string>> {
  if (!accessToken.trim() || accessToken.length > TOKEN_MAX_LENGTH) return { ok: false, code: "bad_response" };
  const result = await requestJson(config.userInfoUrl, {
    headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
  }, deps);
  if (!result.ok) return result;
  const userId = parseUserId(result.value, config.userIdField);
  return userId ? { ok: true, value: userId } : { ok: false, code: "bad_response" };
}

export async function exchangeConsentedIdentity(
  config: HackatimeOAuthConfig,
  input: { attempt: OAuthConsentAttempt; code: string; verifier: string | null },
  deps: ProviderDeps = {},
): Promise<OAuthResult<VerifiedOAuthIdentity> | { ok: false; code: "consent_required" }> {
  const consentedAt = input.attempt.consentedAt;
  if (
    !consentedAt || consentedAt.getTime() > (deps.now ?? new Date()).getTime() ||
    input.attempt.consentVersion !== HACKATIME_CONSENT_VERSION
  ) return { ok: false, code: "consent_required" };
  if (input.attempt.pkceEnabled !== config.pkce) return { ok: false, code: "bad_response" };
  const tokens = await exchangeAuthorizationCode(config, input.code, input.verifier, deps);
  if (!tokens.ok) return tokens;
  const identity = await fetchVerifiedUserId(config, tokens.value.accessToken, deps);
  return identity.ok ? { ok: true, value: { tokens: tokens.value, hackatimeUserId: identity.value } } : identity;
}

export type RevokeHint = "access_token" | "refresh_token";

// RFC 7009: a 200 means the token is revoked or was already invalid. The response body is not read.
export async function revokeToken(
  config: Pick<HackatimeOAuthConfig, "clientId" | "clientSecret">,
  revokeUrl: string,
  token: string,
  hint: RevokeHint,
  deps: ProviderDeps = {},
): Promise<OAuthResult<true>> {
  if (!token.trim() || token.length > TOKEN_MAX_LENGTH) return { ok: false, code: "bad_response" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? OAUTH_TIMEOUT_MS);
  try {
    const response = await (deps.fetch ?? fetch)(revokeUrl, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token, token_type_hint: hint, client_id: config.clientId, client_secret: config.clientSecret }),
      signal: controller.signal,
      redirect: "error",
      cache: "no-store",
    });
    await response.body?.cancel().catch(() => undefined);
    return response.ok ? { ok: true, value: true } : { ok: false, code: responseError(response.status) };
  } catch (error) {
    const name = (error as { name?: unknown })?.name;
    return { ok: false, code: name === "AbortError" || controller.signal.aborted ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
  }
}
