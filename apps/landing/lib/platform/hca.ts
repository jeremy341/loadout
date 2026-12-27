import { createHash, randomBytes } from "node:crypto";
import { parseBirthday } from "./birthday";

// Hack Club Auth sign-in, the pure parts: configuration, the authorize URL, state checks, identity parsing and the rules
// for binding an identity to a Person. Network calls and database writes live in hca-actions.ts.
export const HCA_BASE_URL = "https://auth.hackclub.com";
// The scopes the Hack Club Auth app page allows today. HCA rejects the whole sign-in when a requested scope is not ticked there, so
// only ticked scopes are requested. The Slack id gives the profile picture and verification_status gives the verified state.
// Eligibility depends only on verification_status (lib/platform/eligibility.ts). A birthday is asked for only with the setting below.
export const HCA_SCOPES = "openid profile slack_id verification_status";
// The shipping address scope. Off by default: HQ must tick it on the HCA app page first, or HCA refuses every sign-in. With
// LOADOUT_HCA_ADDRESS=on it is added to whatever scopes are configured, and the primary address is read for the fulfilment desk
// (lib/platform/ship-to.ts). The address is never logged.
export const HCA_ADDRESS_SCOPE = "address";

export function hcaAddressOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.LOADOUT_HCA_ADDRESS?.trim().toLowerCase() === "on";
}

// The birth date scope, as Pixl asks it ("birthdate", answered in the `birthday` field). Off by default for the same reason. With
// LOADOUT_HCA_BIRTHDATE=on it is read and stored sealed (lib/platform/birthday.ts).
export const HCA_BIRTHDATE_SCOPE = "birthdate";

export function hcaBirthdateOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.LOADOUT_HCA_BIRTHDATE?.trim().toLowerCase() === "on";
}

function withOptionalScopes(scopes: string, env: NodeJS.ProcessEnv): string {
  const wanted = [...(hcaBirthdateOn(env) ? [HCA_BIRTHDATE_SCOPE] : []), ...(hcaAddressOn(env) ? [HCA_ADDRESS_SCOPE] : [])];
  if (wanted.length === 0) return scopes;
  const names = scopes.split(" ");
  return [...names, ...wanted.filter((scope) => !names.includes(scope))].join(" ");
}
export const DEFAULT_REDIRECT_URI = "http://localhost:3010/api/auth/hackclub/callback";
export const LOGIN_ATTEMPT_MINUTES = 10;
export const NONCE_COOKIE = "loadout_login_nonce";
export const PKCE_COOKIE = "loadout_login_pkce";
export const SIGN_IN_PATH = "/dashboard/sign-in";

export type HcaConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  baseUrl: string;
  scopes: string;
  pkceEnabled: boolean;
};

export type HcaConfigIssue = { name: string; issue: "missing" | "invalid" | "host_mismatch" };

const CALLBACK_PATH = "/api/auth/hackclub/callback";

function parseUrl(value: string | undefined): URL | null {
  if (!value?.trim()) return null;
  try {
    return new URL(value.trim());
  } catch {
    return null;
  }
}

function isCallbackUrl(url: URL, production: boolean): boolean {
  if (url.pathname !== CALLBACK_PATH || url.search || url.hash || url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  return !production && url.protocol === "http:" && ["localhost", "127.0.0.1", "review.localhost"].includes(url.hostname);
}

function isScopeList(value: string): boolean {
  const names = value.trim().split(/[\s,]+/);
  return names.length > 0 && names.every((name) => /^[a-z_]+$/.test(name)) && names.includes("openid");
}

// Used by the pre-deploy checker. Issues contain environment variable names only, never supplied values.
export function validateHcaEnvironment(env: NodeJS.ProcessEnv = process.env): HcaConfigIssue[] {
  const issues: HcaConfigIssue[] = [];
  for (const name of ["HCA_CLIENT_ID", "HCA_CLIENT_SECRET"] as const) {
    const value = env[name]?.trim();
    if (!value) issues.push({ name, issue: "missing" });
    else if (/\s/.test(value)) issues.push({ name, issue: "invalid" });
  }

  const redirectValue = env.HCA_REDIRECT_URI?.trim();
  const redirect = parseUrl(redirectValue);
  if (!redirectValue) issues.push({ name: "HCA_REDIRECT_URI", issue: "missing" });
  else if (!redirect || !isCallbackUrl(redirect, true)) issues.push({ name: "HCA_REDIRECT_URI", issue: "invalid" });

  const siteValue = env.NEXT_PUBLIC_LOADOUT_SITE_URL?.trim();
  const site = parseUrl(siteValue);
  if (!siteValue) issues.push({ name: "NEXT_PUBLIC_LOADOUT_SITE_URL", issue: "missing" });
  else if (!site || site.protocol !== "https:" || site.pathname !== "/" || site.search || site.hash || site.username || site.password) {
    issues.push({ name: "NEXT_PUBLIC_LOADOUT_SITE_URL", issue: "invalid" });
  }
  if (redirect && site && redirect.host !== site.host) issues.push({ name: "HCA_REDIRECT_URI", issue: "host_mismatch" });

  const scopes = env.HCA_SCOPES?.trim();
  if (!scopes) issues.push({ name: "HCA_SCOPES", issue: "missing" });
  else if (!isScopeList(scopes)) issues.push({ name: "HCA_SCOPES", issue: "invalid" });
  return issues;
}

// Space separated scope names from HCA_SCOPES, or the default. Anything outside [a-z_ ] is dropped so a stray character cannot reach the URL.
export function hcaScopes(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.HCA_SCOPES?.trim();
  if (!raw) return withOptionalScopes(HCA_SCOPES, env);
  const names = raw.split(/[\s,]+/).filter((name) => /^[a-z_]+$/.test(name));
  return withOptionalScopes(names.includes("openid") && names.length > 0 ? names.join(" ") : HCA_SCOPES, env);
}

// Missing or invalid production settings keep sign-in unavailable. Development may use the local callback for preview work.
export function hcaConfig(env: NodeJS.ProcessEnv = process.env): HcaConfig | null {
  const clientId = env.HCA_CLIENT_ID?.trim();
  const clientSecret = env.HCA_CLIENT_SECRET?.trim();
  const production = env.NODE_ENV === "production";
  if (!clientId || !clientSecret || /\s/.test(clientId) || /\s/.test(clientSecret)) return null;
  if (production && validateHcaEnvironment(env).length > 0) return null;

  const redirectUri = env.HCA_REDIRECT_URI?.trim() || (production ? "" : DEFAULT_REDIRECT_URI);
  const redirect = parseUrl(redirectUri);
  if (!redirect || !isCallbackUrl(redirect, production)) return null;

  return {
    clientId,
    clientSecret,
    redirectUri,
    baseUrl: HCA_BASE_URL,
    scopes: hcaScopes(env),
    pkceEnabled: env.HCA_PKCE_ENABLED?.trim().toLowerCase() === "true",
  };
}

// The review site signs staff in by itself, as Pixl's dashboard does: its own callback address on its own host, and a cookie that
// stays on that host. HCA_REVIEW_REDIRECT_URI has to be added to the same app on Hack Club Auth.
export const REVIEW_LOGIN_PATH = "/login";

export function reviewHcaConfig(env: NodeJS.ProcessEnv = process.env): HcaConfig | null {
  const config = hcaConfig(env);
  if (!config) return null;
  const production = env.NODE_ENV === "production";
  const redirectUri = env.HCA_REVIEW_REDIRECT_URI?.trim() ?? "";
  const redirect = parseUrl(redirectUri);
  if (!redirect || !isCallbackUrl(redirect, production)) return null;
  return { ...config, redirectUri };
}

// Which sign-in a request on this host runs, and where its errors land.
export function hcaConfigFor(review: boolean, env: NodeJS.ProcessEnv = process.env): HcaConfig | null {
  return review ? reviewHcaConfig(env) : hcaConfig(env);
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

// 32 random bytes, base64url. Only the hash of the state is stored.
export function newRandom(): string {
  return randomBytes(32).toString("base64url");
}

export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function attemptExpiry(now: Date): Date {
  return new Date(now.getTime() + LOGIN_ATTEMPT_MINUTES * 60 * 1000);
}

export function buildAuthorizeUrl(
  config: Pick<HcaConfig, "clientId" | "redirectUri" | "baseUrl"> & { scopes?: string },
  state: string,
  security?: { nonce?: string; codeChallenge?: string },
): string {
  const url = new URL("/oauth/authorize", config.baseUrl);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", config.scopes ?? HCA_SCOPES);
  url.searchParams.set("state", state);
  if (security?.nonce) url.searchParams.set("nonce", security.nonce);
  if (security?.codeChallenge) {
    url.searchParams.set("code_challenge", security.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
  }
  return url.toString();
}

export type SignInError =
  | "not_configured"
  | "invalid_state"
  | "expired_state"
  | "denied"
  | "token_failed"
  | "throttled"
  | "identity_failed"
  | "identity_conflict"
  | "owner_email_unverified"
  | "account_closed"
  | "not_staff"
  | "gate_failed"
  | "sponsor_failed"
  | "server_error";

export const SIGN_IN_ERROR_MESSAGES: Record<SignInError, string> = {
  not_configured: "Sign-in is not configured on this server yet.",
  invalid_state: "That sign-in link was not valid. Start again.",
  expired_state: "Sign-in took too long. Start again.",
  denied: "Hack Club Auth did not give access, so you are not signed in.",
  token_failed: "Hack Club Auth would not complete the sign-in. Try again in a moment.",
  throttled: "Too many tries in a row. Wait a minute, then try again.",
  identity_failed: "We could not read your details from Hack Club Auth. Try again in a moment.",
  identity_conflict: "That Hack Club Auth account does not match the account on this email. Ask the team for help.",
  owner_email_unverified: "This address is an owner address, and Hack Club Auth has not verified it. Ask the team for help.",
  account_closed: "This account cannot sign in. Contact the team.",
  not_staff: "That Hack Club account is not on the LOADOUT staff team. If it should be, ask an owner.",
  gate_failed: "That access password was not right. Ask an admin for the shared password and try again.",
  sponsor_failed: "That sponsor password was not right. Check it and try again.",
  server_error: "Something went wrong on our side. Try again in a moment.",
};

export function isSignInError(value: unknown): value is SignInError {
  return typeof value === "string" && Object.hasOwn(SIGN_IN_ERROR_MESSAGES, value);
}

// Errors go back to the sign-in page as a short code only; the page maps it to a plain message.
export function signInErrorPath(code: SignInError): string {
  return `${SIGN_IN_PATH}?error=${code}`;
}

export type StoredAttempt = { stateHash: string; nonceHash: string; expiresAt: Date };

// The callback must find an attempt for this state, inside its window, started by this same browser (nonce cookie).
export function checkAttempt(
  attempt: StoredAttempt | null,
  nonce: string | null | undefined,
  now: Date,
): { ok: true } | { ok: false; error: SignInError } {
  if (!attempt) return { ok: false, error: "invalid_state" };
  if (attempt.expiresAt.getTime() <= now.getTime()) return { ok: false, error: "expired_state" };
  if (!nonce || sha256(nonce) !== attempt.nonceHash) return { ok: false, error: "invalid_state" };
  return { ok: true };
}

export type HcaIdentity = {
  id: string;
  email: string | null;
  displayName: string;
  // Kept only sealed (legal-name.ts). Never logged.
  legalName?: { first: string; last: string } | null;
  // "YYYY-MM-DD", only when the birthdate scope was granted. Kept only sealed. Never logged.
  birthday?: string;
  verificationStatus: string | null;
  slackId: string | null;
  // The primary shipping address, only when the address scope was granted and HCA returned one. Never logged.
  shipTo: ShipTo | null;
  // Whether that list held a complete address. null when HCA sent no list, so nothing is known either way.
  hasAddress: boolean | null;
};

export type ShipTo = {
  name: string;
  line1: string;
  line2: string | null;
  city: string;
  region: string | null;
  postcode: string | null;
  country: string;
};

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}


// A Slack member id such as U0A2SJ7B739. Anything else is no id, so it is never put in a Slack API address.
export function parseSlackId(value: unknown): string | null {
  return typeof value === "string" && /^[UW][A-Z0-9]{6,20}$/.test(value.trim()) ? value.trim() : null;
}

// Reads the /api/v1/me body without trusting its shape. Returns null when there is no usable id.
export function parseIdentity(body: unknown): HcaIdentity | null {
  if (!body || typeof body !== "object") return null;
  const identity = (body as { identity?: unknown }).identity;
  if (!identity || typeof identity !== "object") return null;
  const raw = identity as Record<string, unknown>;
  const id = text(raw.id, 200);
  if (!id) return null;
  const email = text(raw.primary_email, 320)?.toLowerCase() ?? null;
  const first = text(raw.first_name, 100) ?? "";
  const last = text(raw.last_name, 100) ?? "";
  const name = [first, last].filter(Boolean).join(" ");
  const shipTo = parseShipTo(raw.addresses, name);
  const birthday = parseBirthday(raw.birthday);
  return {
    id,
    email: email && /^[^\s@]+@[^\s@]+$/.test(email) ? email : null,
    legalName: name ? { first, last } : null,
    ...(birthday ? { birthday } : {}),
    displayName: name || `Builder ${id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6)}`,
    verificationStatus: text(raw.verification_status, 60),
    slackId: parseSlackId(raw.slack_id),
    shipTo,
    hasAddress: Array.isArray(raw.addresses) ? shipTo !== null : null,
  };
}

// HCA lists addresses as objects with first_name, last_name, line_1, line_2, city, state, postal_code and country. The one marked
// primary wins, else the first. Anything without a first line, a city and a country is no address. The phone number is not read.
export function parseShipTo(value: unknown, fallbackName = ""): ShipTo | null {
  if (!Array.isArray(value)) return null;
  const entries = value.filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object");
  const chosen = entries.find((entry) => entry.primary === true) ?? entries[0];
  if (!chosen) return null;
  const line1 = text(chosen.line_1, 200);
  const city = text(chosen.city, 120);
  const country = text(chosen.country, 80);
  if (!line1 || !city || !country) return null;
  const name = [text(chosen.first_name, 100), text(chosen.last_name, 100)].filter(Boolean).join(" ") || fallbackName;
  return {
    name: name.slice(0, 200),
    line1,
    line2: text(chosen.line_2, 200),
    city,
    region: text(chosen.state, 120),
    postcode: text(chosen.postal_code, 40),
    country,
  };
}

// An identity with no email still needs a unique address for the Person row; this one can never receive mail. A hash of the raw
// id keeps two identities apart even when their ids sanitize to the same text (for example "!!!" and "???").
export function placeholderEmail(hcaId: string): string {
  const safe = hcaId.replace(/[^a-zA-Z0-9]/g, "").toLowerCase().slice(0, 24) || "id";
  return `hca-${safe}-${sha256(hcaId).slice(0, 12)}@users.invalid`;
}

export type BindingPerson = { id: string; hcaId: string | null };
export type BindingDecision =
  | { action: "use"; personId: string }
  | { action: "link"; personId: string }
  | { action: "create" }
  | { action: "conflict" };

// One HCA identity belongs to one Person, and one Person to one identity. Order: a Person already bound to this id; else a
// Person with the same email, but only if that Person is not bound to a different identity; else a new Person. Reserved .test
// addresses belong to the local test accounts, so an HCA identity never links to or creates one (including an owner address).
export function decideBinding(input: {
  hcaId: string;
  email: string | null;
  byHcaId: BindingPerson | null;
  byEmail: BindingPerson | null;
}): BindingDecision {
  const { hcaId, email, byHcaId, byEmail } = input;
  if (byHcaId) return { action: "use", personId: byHcaId.id };
  if (email?.trim().toLowerCase().endsWith(".test")) return { action: "conflict" };
  if (email && byEmail) {
    if (byEmail.hcaId && byEmail.hcaId !== hcaId) return { action: "conflict" };
    return { action: "link", personId: byEmail.id };
  }
  return { action: "create" };
}
