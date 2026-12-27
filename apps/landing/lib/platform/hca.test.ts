import { describe, expect, test } from "bun:test";
import * as hca from "./hca";
import { processEnv } from "./process-env.test-helper";
import {
  attemptExpiry,
  buildAuthorizeUrl,
  checkAttempt,
  decideBinding,
  hcaConfig,
  isSignInError,
  newRandom,
  parseIdentity,
  placeholderEmail,
  sha256,
  signInErrorPath,
  SIGN_IN_ERROR_MESSAGES,
  hcaScopes,
  hcaAddressOn,
  HCA_ADDRESS_SCOPE,
  parseShipTo,
} from "./hca";

describe("hcaConfig", () => {
  const productionEnv = processEnv({
    NODE_ENV: "production",
    HCA_CLIENT_ID: "test-client-id",
    HCA_CLIENT_SECRET: "test-client-secret",
    HCA_REDIRECT_URI: "https://loadout.test/api/auth/hackclub/callback",
    HCA_SCOPES: "openid profile",
    NEXT_PUBLIC_LOADOUT_SITE_URL: "https://loadout.test",
  });

  test("uses the local callback only in development", () => {
    expect(hcaConfig(processEnv({}))).toBeNull();
    expect(hcaConfig(processEnv({ HCA_CLIENT_ID: "  " }))).toBeNull();
    const config = hcaConfig(processEnv({ NODE_ENV: "development", HCA_CLIENT_ID: "abc", HCA_CLIENT_SECRET: "s" }));
    expect(config?.redirectUri).toBe("http://localhost:3010/api/auth/hackclub/callback");
    expect(config?.clientSecret).toBe("s");
    expect(config?.pkceEnabled).toBe(false);
  });

  test("fails closed in production when credentials, callback, scopes, or matching site host are missing", () => {
    expect(hcaConfig(productionEnv)).not.toBeNull();
    expect(hcaConfig({ ...productionEnv, HCA_CLIENT_ID: "" })).toBeNull();
    expect(hcaConfig({ ...productionEnv, HCA_CLIENT_SECRET: "" })).toBeNull();
    expect(hcaConfig({ ...productionEnv, HCA_REDIRECT_URI: "" })).toBeNull();
    expect(hcaConfig({ ...productionEnv, HCA_SCOPES: "profile" })).toBeNull();
    expect(hcaConfig({ ...productionEnv, HCA_REDIRECT_URI: "https://other.test/api/auth/hackclub/callback" })).toBeNull();
    expect(hcaConfig({ ...productionEnv, HCA_REDIRECT_URI: "http://loadout.test/api/auth/hackclub/callback" })).toBeNull();
  });

  test("enables PKCE only when explicitly enabled", () => {
    expect(hcaConfig({ ...productionEnv, HCA_PKCE_ENABLED: "true" })?.pkceEnabled).toBe(true);
    expect(hcaConfig({ ...productionEnv, HCA_PKCE_ENABLED: "false" })?.pkceEnabled).toBe(false);
  });
});

describe("buildAuthorizeUrl", () => {
  test("code flow with the sign-in scopes and the state", () => {
    const url = new URL(buildAuthorizeUrl({ clientId: "abc", redirectUri: "http://x/cb", baseUrl: "https://auth.hackclub.com" }, "st"));
    expect(url.origin + url.pathname).toBe("https://auth.hackclub.com/oauth/authorize");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("openid profile slack_id verification_status");
    expect(url.searchParams.get("state")).toBe("st");
    expect(url.searchParams.get("code_challenge")).toBeNull();
    expect(url.searchParams.get("nonce")).toBeNull();
  });

  test("adds S256 PKCE and the OIDC nonce when supplied", () => {
    const build = buildAuthorizeUrl as unknown as (
      config: { clientId: string; redirectUri: string; baseUrl: string },
      state: string,
      security?: { nonce?: string; codeChallenge?: string },
    ) => string;
    const url = new URL(build(
      { clientId: "abc", redirectUri: "https://loadout.test/cb", baseUrl: "https://auth.hackclub.com" },
      "state-value",
      { nonce: "nonce-value", codeChallenge: "challenge-value" },
    ));
    expect(url.searchParams.get("nonce")).toBe("nonce-value");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-value");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  });
});

describe("PKCE", () => {
  test("derives the RFC 7636 S256 challenge", () => {
    const createChallenge = (hca as unknown as Record<string, unknown>).pkceChallenge;
    expect(typeof createChallenge).toBe("function");
    if (typeof createChallenge !== "function") return;
    expect((createChallenge as (verifier: string) => string)("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
      .toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});

describe("validateHcaEnvironment", () => {
  const validate = (hca as unknown as Record<string, unknown>).validateHcaEnvironment;
  const check = typeof validate === "function"
    ? validate as (env: NodeJS.ProcessEnv) => Array<{ name: string; issue: string }>
    : null;
  const validEnv = processEnv({
    HCA_CLIENT_ID: "private-client-id-placeholder",
    HCA_CLIENT_SECRET: "private-client-secret-placeholder",
    HCA_REDIRECT_URI: "https://loadout.test/api/auth/hackclub/callback",
    HCA_SCOPES: "openid profile slack_id",
    NEXT_PUBLIC_LOADOUT_SITE_URL: "https://loadout.test",
  });

  test("accepts complete production configuration without returning its values", () => {
    expect(typeof check).toBe("function");
    if (!check) return;
    expect(check(validEnv)).toEqual([]);
  });

  test("reports missing required variables by name and does not include supplied values", () => {
    expect(typeof check).toBe("function");
    if (!check) return;
    const issues = check(processEnv({}));
    expect(issues.map(({ name }) => name)).toEqual(expect.arrayContaining([
      "HCA_CLIENT_ID",
      "HCA_CLIENT_SECRET",
      "HCA_REDIRECT_URI",
      "HCA_SCOPES",
      "NEXT_PUBLIC_LOADOUT_SITE_URL",
    ]));
    expect(JSON.stringify(check(validEnv))).not.toContain("private-client");
  });

  test("rejects insecure, wrong-path, and mismatched redirect URIs and scopes without openid", () => {
    expect(typeof check).toBe("function");
    if (!check) return;
    const invalid = check({
      ...validEnv,
      HCA_REDIRECT_URI: "http://other.test/not-the-callback",
      HCA_SCOPES: "profile slack_id",
    });
    expect(invalid.some((issue) => issue.name === "HCA_REDIRECT_URI")).toBe(true);
    expect(invalid.some((issue) => issue.name === "HCA_SCOPES")).toBe(true);
  });

  test("rejects client identifiers and secrets containing whitespace without echoing them", () => {
    expect(typeof check).toBe("function");
    if (!check) return;
    const invalid = check({
      ...validEnv,
      HCA_CLIENT_ID: "private id placeholder",
      HCA_CLIENT_SECRET: "private secret placeholder",
    });
    expect(invalid).toContainEqual({ name: "HCA_CLIENT_ID", issue: "invalid" });
    expect(invalid).toContainEqual({ name: "HCA_CLIENT_SECRET", issue: "invalid" });
    expect(JSON.stringify(invalid)).not.toContain("private");
  });
});

describe("random and hashing", () => {
  test("32 bytes of base64url, different each time", () => {
    const a = newRandom();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newRandom()).not.toBe(a);
    expect(sha256("a")).toHaveLength(64);
  });
});

describe("checkAttempt", () => {
  const now = new Date("2026-11-16T12:00:00Z");
  const attempt = { stateHash: "h", nonceHash: sha256("nonce"), expiresAt: attemptExpiry(now) };
  test("accepts a live attempt from the same browser", () => {
    expect(checkAttempt(attempt, "nonce", now)).toEqual({ ok: true });
  });
  test("refuses unknown, expired and other-browser attempts", () => {
    expect(checkAttempt(null, "nonce", now)).toEqual({ ok: false, error: "invalid_state" });
    expect(checkAttempt(attempt, "nonce", attempt.expiresAt)).toEqual({ ok: false, error: "expired_state" });
    expect(checkAttempt(attempt, "other", now)).toEqual({ ok: false, error: "invalid_state" });
    expect(checkAttempt(attempt, null, now)).toEqual({ ok: false, error: "invalid_state" });
  });
});

describe("placeholderEmail", () => {
  test("is stable for one id and unique for ids that sanitize alike", () => {
    expect(placeholderEmail("abc!")).toBe(placeholderEmail("abc!"));
    expect(placeholderEmail("abc!")).not.toBe(placeholderEmail("abc?"));
    expect(placeholderEmail("!!!")).not.toBe(placeholderEmail("???"));
    expect(placeholderEmail("!!!")).toMatch(/^hca-[a-z0-9-]+@users\.invalid$/);
  });
});

describe("parseIdentity", () => {
  test("reads the fields it needs", () => {
    const identity = parseIdentity({
      identity: { id: "ident!abc123", primary_email: "A@B.org", first_name: "Sam", last_name: "Lee", birthday: "2010-05-05", verification_status: "verified" },
    });
    expect(identity).toMatchObject({ id: "ident!abc123", email: "a@b.org", displayName: "Sam Lee", verificationStatus: "verified" });
    expect(identity?.birthday).toBe("2010-05-05");
  });
  test("takes only a real past date as a birthday, and asks for it only with its setting", () => {
    for (const bad of ["2010-02-30", "05/05/2010", "1800-01-01", "3000-01-01", ""]) {
      expect(parseIdentity({ identity: { id: "x1", birthday: bad } })).not.toHaveProperty("birthday");
    }
    expect(hcaScopes({} as unknown as NodeJS.ProcessEnv)).not.toContain("birthdate");
    expect(hcaScopes({ LOADOUT_HCA_BIRTHDATE: "on", LOADOUT_HCA_ADDRESS: "on" } as unknown as NodeJS.ProcessEnv).split(" ")).toEqual(["openid", "profile", "slack_id", "verification_status", "birthdate", "address"]);
  });
  test("survives missing and wrong typed fields", () => {
    expect(parseIdentity(null)).toBeNull();
    expect(parseIdentity({})).toBeNull();
    expect(parseIdentity({ identity: { id: 5 } })).toBeNull();
    const odd = parseIdentity({ identity: { id: "x1", primary_email: "not an email", birthday: 7, verification_status: {} } });
    expect(odd).toMatchObject({ email: null, verificationStatus: null });
    expect(odd).not.toHaveProperty("birthday");
    expect(odd?.displayName).toContain("Builder");
  });
  test("has no address unless Hack Club Auth sent one", () => {
    const identity = parseIdentity({ identity: { id: "ident!abc123", first_name: "Sam" } });
    expect(identity?.shipTo).toBeNull();
    expect(identity?.hasAddress).toBeNull();
  });
  test("says whether the address list held a complete address", () => {
    expect(parseIdentity({ identity: { id: "x1", addresses: [] } })?.hasAddress).toBe(false);
    expect(parseIdentity({ identity: { id: "x1", addresses: [{ line_1: "9 Lane" }] } })?.hasAddress).toBe(false);
    expect(parseIdentity({ identity: { id: "x1", addresses: [{ line_1: "9 Lane", city: "Oslo", country: "NO" }] } })?.hasAddress).toBe(true);
  });
  test("keeps the primary address and never the phone number", () => {
    const identity = parseIdentity({
      identity: {
        id: "ident!abc123",
        first_name: "Sam",
        last_name: "Lee",
        addresses: [
          { primary: false, first_name: "Old", last_name: "Place", line_1: "1 Old Road", city: "Leeds", country: "GB" },
          { primary: true, line_1: "2 New Street", line_2: "Flat 3", city: "York", state: "North Yorkshire", postal_code: "YO1 7HH", country: "GB", phone_number: "+44 1234" },
        ],
      },
    });
    expect(identity?.shipTo).toEqual({ name: "Sam Lee", line1: "2 New Street", line2: "Flat 3", city: "York", region: "North Yorkshire", postcode: "YO1 7HH", country: "GB" });
    expect(JSON.stringify(identity?.shipTo)).not.toContain("1234");
  });
});

describe("parseShipTo", () => {
  test("takes the first address when none is marked primary, and the address's own name when it has one", () => {
    expect(parseShipTo([{ first_name: "Ada", line_1: "9 Lane", city: "Oslo", country: "NO" }], "Fallback")).toMatchObject({ name: "Ada", line1: "9 Lane", line2: null, region: null, postcode: null });
    expect(parseShipTo([{ line_1: "9 Lane", city: "Oslo", country: "NO" }], "Fallback")?.name).toBe("Fallback");
  });
  test("refuses an address without a street, town or country, and anything that is not a list", () => {
    expect(parseShipTo([{ line_1: "9 Lane", city: "Oslo" }])).toBeNull();
    expect(parseShipTo([{ city: "Oslo", country: "NO" }])).toBeNull();
    expect(parseShipTo([{ line_1: 7, city: "Oslo", country: "NO" }])).toBeNull();
    expect(parseShipTo([])).toBeNull();
    expect(parseShipTo({ line_1: "9 Lane", city: "Oslo", country: "NO" })).toBeNull();
    expect(parseShipTo(null)).toBeNull();
  });
});

describe("decideBinding", () => {
  test("uses the person already bound to the id", () => {
    expect(decideBinding({ hcaId: "i1", email: "a@b.org", byHcaId: { id: "p1", hcaId: "i1" }, byEmail: null })).toEqual({ action: "use", personId: "p1" });
  });
  test("links an unbound person with the same email", () => {
    expect(decideBinding({ hcaId: "i1", email: "a@b.org", byHcaId: null, byEmail: { id: "p2", hcaId: null } })).toEqual({ action: "link", personId: "p2" });
  });
  test("never links two identities to one person", () => {
    expect(decideBinding({ hcaId: "i1", email: "a@b.org", byHcaId: null, byEmail: { id: "p2", hcaId: "i9" } })).toEqual({ action: "conflict" });
  });
  test("never links onto a local test address", () => {
    expect(decideBinding({ hcaId: "i1", email: "builder@loadout.test", byHcaId: null, byEmail: { id: "p3", hcaId: null } })).toEqual({ action: "conflict" });
  });
  test("never creates a local test address, including an owner, whatever its case", () => {
    expect(decideBinding({ hcaId: "i1", email: "staff@loadout.test", byHcaId: null, byEmail: null })).toEqual({ action: "conflict" });
    expect(decideBinding({ hcaId: "i1", email: " STAFF@LOADOUT.TEST ", byHcaId: null, byEmail: null })).toEqual({ action: "conflict" });
    expect(decideBinding({ hcaId: "i1", email: "STAFF@LOADOUT.TEST", byHcaId: null, byEmail: { id: "p3", hcaId: null } })).toEqual({ action: "conflict" });
  });
  test("creates a person when nothing matches", () => {
    expect(decideBinding({ hcaId: "i1", email: null, byHcaId: null, byEmail: null })).toEqual({ action: "create" });
  });
});

describe("error redirects", () => {
  test("short codes with plain messages", () => {
    expect(signInErrorPath("expired_state")).toBe("/dashboard/sign-in?error=expired_state");
    expect(isSignInError("denied")).toBe(true);
    expect(isSignInError("<script>")).toBe(false);
    for (const message of Object.values(SIGN_IN_ERROR_MESSAGES)) expect(message).not.toMatch(/[–—]| - /);
  });
});

describe("hcaScopes", () => {
  test("uses the default when the variable is empty", () => {
    expect(hcaScopes(processEnv({}))).toBe("openid profile slack_id verification_status");
  });
  test("splits on spaces and commas and keeps only scope-shaped words", () => {
    expect(hcaScopes(processEnv({ HCA_SCOPES: "openid profile, slack_id  verification_status" }))).toBe("openid profile slack_id verification_status");
    expect(hcaScopes(processEnv({ HCA_SCOPES: "openid profile%20evil&x=1" }))).toBe("openid");
  });
  test("falls back to the default when openid is missing", () => {
    expect(hcaScopes(processEnv({ HCA_SCOPES: "profile slack_id" }))).toBe("openid profile slack_id verification_status");
  });
  test("asks for the address only when LOADOUT_HCA_ADDRESS is on, because HCA refuses a scope the app page has not ticked", () => {
    expect(hcaAddressOn(processEnv({}))).toBe(false);
    expect(hcaAddressOn(processEnv({ LOADOUT_HCA_ADDRESS: "yes" }))).toBe(false);
    expect(hcaAddressOn(processEnv({ LOADOUT_HCA_ADDRESS: " ON " }))).toBe(true);
    expect(hcaScopes(processEnv({ LOADOUT_HCA_ADDRESS: "off" }))).not.toContain(HCA_ADDRESS_SCOPE);
    expect(hcaScopes(processEnv({ LOADOUT_HCA_ADDRESS: "on" }))).toBe(`openid profile slack_id verification_status ${HCA_ADDRESS_SCOPE}`);
    expect(hcaScopes(processEnv({ LOADOUT_HCA_ADDRESS: "on", HCA_SCOPES: "openid address" }))).toBe("openid address");
  });
});
