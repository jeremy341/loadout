import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { attemptExpiry, sha256, type HcaIdentity } from "./hca";
import { fetchStub } from "./fetch-stub.test-helper";

const testEnv: Record<string, string | undefined> = process.env;

const T0 = new Date("2026-11-20T12:00:00.000Z");

type AttemptRow = { state: string; nonceHash: string; expiresAt: Date };
type PersonRow = { id: string; hcaId: string | null; bannedAt: Date | null; birthday?: Date | null };

// In-memory stand-ins for the two tables these actions touch. The fake $queryRaw behaves like the database: it only returns a
// LoginAttempt row when BOTH the state and the nonce in the DELETE match, and it only returns one row once.
const attempts = new Map<string, AttemptRow>();
const hits = new Map<string, number>();
let personByHcaId: PersonRow | null = null;
let personByEmail: PersonRow | null = null;
let bannedAtAfter: Date | null = null;
let openBans: Array<{ id: string; liftedAt: Date | null; expiresAt: Date | null }> = [];
let updateManyCount = 1;
let transactions = 0;
const linkWhere: Array<Record<string, unknown>> = [];
const createdSessions: Array<Record<string, unknown>> = [];
const personWrites: Array<Record<string, unknown>> = [];

const fakePrisma = {
  $transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
    transactions++;
    return fn(fakePrisma);
  },
  $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join(" ");
    if (sql.includes("DELETE FROM \"LoginAttempt\"")) {
      expect(sql).toContain("RETURNING");
      expect(sql).toContain("\"nonceHash\"");
      const [stateHash, nonceHash] = values as [string, string | null];
      const row = attempts.get(stateHash);
      if (!row || row.nonceHash !== nonceHash) return [];
      attempts.delete(stateHash);
      return [{ state: row.state, nonceHash: row.nonceHash, expiresAt: row.expiresAt }];
    }
    if (sql.includes("INSERT INTO \"RateLimitHit\"")) {
      const key = `${String(values[0])}:${values[1] instanceof Date ? values[1].getTime() : Number(values[1])}`;
      const count = (hits.get(key) ?? 0) + 1;
      hits.set(key, count);
      return [{ count }];
    }
    // releaseExpiredBan locks the Person row before it re-reads the bans.
    if (sql.includes("FROM \"Person\"") && sql.includes("FOR UPDATE")) return [{ id: values[0] }];
    throw new Error(`Unexpected raw query: ${sql}`);
  },
  loginAttempt: {
    deleteMany: async () => ({ count: 0 }),
    create: async ({ data }: { data: AttemptRow }) => {
      attempts.set(data.state, data);
      return data;
    },
  },
  person: {
    findUnique: async ({ where }: { where: Record<string, unknown> }) => {
      if ("hcaId" in where) return personByHcaId;
      if ("email" in where) return personByEmail;
      if ("id" in where) return { id: where.id as string, bannedAt: bannedAtAfter };
      return null;
    },
    updateMany: async (args: { where: Record<string, unknown>; data?: Record<string, unknown> }) => {
      if (args.data) personWrites.push(args.data);
      // releaseExpiredBan clears the flag through its own updateMany; the link update has the hcaId/email conditions.
      if (args.where.bannedAt && typeof args.where.bannedAt === "object") {
        bannedAtAfter = null;
        return { count: 1 };
      }
      linkWhere.push(args.where);
      return { count: updateManyCount };
    },
    update: async ({ data }: { data: Record<string, unknown> }) => { personWrites.push(data); return {}; },
    create: async ({ data }: { data: Record<string, unknown> }) => { personWrites.push(data); return { id: "new-person" }; },
  },
  // No account on record was erased while banned (erased-ban.db.test.ts covers the ones that were).
  erasedBan: {
    findUnique: async () => null,
    count: async () => 0,
  },
  ban: {
    findMany: async () => openBans,
  },
  auditEvent: {
    create: async () => ({}),
  },
  session: {
    create: async ({ data }: { data: Record<string, unknown> }) => {
      createdSessions.push(data);
      return data;
    },
  },
};

// Keep this flow test isolated from generated Prisma and any database service.
const savedEnv = { ...process.env };
process.env.DATABASE_URL = "postgres://unused@localhost/loadout";
mock.module("./db", () => ({
  db: () => fakePrisma,
  databaseConfigured: () => Boolean(process.env.DATABASE_URL),
}));

const { consumeAttempt, bindIdentity } = await import("./hca-actions");
const { GET } = await import("../../app/api/auth/hackclub/start/route");
const { GET: callback } = await import("../../app/api/auth/hackclub/callback/route");

afterAll(() => {
  for (const key of [
    "DATABASE_URL",
    "HCA_CLIENT_ID",
    "HCA_CLIENT_SECRET",
    "HCA_REDIRECT_URI",
    "HCA_SCOPES",
    "HCA_PKCE_ENABLED",
    "NEXT_PUBLIC_LOADOUT_SITE_URL",
    "LOADOUT_PLATFORM_PASSWORD",
    "LOADOUT_TRUST_PROXY",
    "NODE_ENV",
  ] as const) {
    const value = savedEnv[key];
    if (value === undefined) delete testEnv[key];
    else testEnv[key] = value;
  }
});

// Re-establish the fake client before every case: the runner shares globalThis across test files,
// and another file can replace the cached client between this file's cases.
beforeEach(() => {
  process.env.DATABASE_URL = "postgres://unused@localhost/loadout";
  createdSessions.length = 0;
});

const startRequest = (ip: string) =>
  new Request("https://loadout.test/api/auth/hackclub/start", { headers: { "x-forwarded-for": ip } });

const PKCE_COOKIE = "loadout_login_pkce";
const NONCE_COOKIE = "loadout_login_nonce";
const CALLBACK_URI = "https://loadout.test/api/auth/hackclub/callback";

function setProductionHcaEnv(overrides: Record<string, string | undefined> = {}): void {
  const values: Record<string, string | undefined> = {
    NODE_ENV: "production",
    DATABASE_URL: "postgres://unused@localhost/loadout",
    HCA_CLIENT_ID: "test-client-id",
    HCA_CLIENT_SECRET: "test-client-secret-value",
    HCA_REDIRECT_URI: CALLBACK_URI,
    HCA_SCOPES: "openid profile",
    HCA_PKCE_ENABLED: "true",
    NEXT_PUBLIC_LOADOUT_SITE_URL: "https://loadout.test",
    LOADOUT_PLATFORM_PASSWORD: "",
    LOADOUT_TRUST_PROXY: "true",
    ...overrides,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete testEnv[key];
    else testEnv[key] = value;
  }
}

function callbackRequest(input: {
  state?: string;
  nonce?: string;
  verifier?: string;
  code?: string;
  error?: string;
}): Request {
  const params = new URLSearchParams();
  if (input.state) params.set("state", input.state);
  if (input.code) params.set("code", input.code);
  if (input.error) params.set("error", input.error);
  const cookies = [
    input.nonce ? `${NONCE_COOKIE}=${input.nonce}` : "",
    input.verifier ? `${PKCE_COOKIE}=${input.verifier}` : "",
  ].filter(Boolean).join("; ");
  return new Request(`https://request.test/api/auth/hackclub/callback?${params}`, {
    headers: cookies ? { cookie: cookies } : {},
  });
}

async function startedSignIn() {
  const response = await GET(startRequest("203.0.113.8"));
  const authorizeUrl = new URL(response.headers.get("location") ?? "https://invalid.test");
  return {
    response,
    authorizeUrl,
    state: authorizeUrl.searchParams.get("state") ?? "",
    nonce: response.cookies.get(NONCE_COOKIE)?.value ?? "",
    verifier: response.cookies.get(PKCE_COOKIE)?.value ?? "",
  };
}

describe("consumeAttempt", () => {
  beforeEach(() => {
    attempts.clear();
  });

  test("validates the nonce in the atomic delete: a leaked state cannot consume the real attempt", async () => {
    const state = "leaked-state";
    const nonce = "right-nonce";
    attempts.set(sha256(state), { state: sha256(state), nonceHash: sha256(nonce), expiresAt: attemptExpiry(T0) });

    expect(await consumeAttempt(state, "wrong-nonce", T0)).toEqual({ ok: false, error: "invalid_state" });
    // The wrong nonce matched no row, so the real browser still has a live attempt.
    expect(attempts.size).toBe(1);
    expect(await consumeAttempt(state, nonce, T0)).toEqual({ ok: true });
    expect(attempts.size).toBe(0);
    // A second callback on the same state+nonce gets nothing: the first DELETE consumed the row.
    expect(await consumeAttempt(state, nonce, T0)).toEqual({ ok: false, error: "invalid_state" });
  });

  test("expired attempts are consumed and reported, unknown state and missing nonce are invalid", async () => {
    const state = "old-state";
    const nonce = "nonce";
    attempts.set(sha256(state), { state: sha256(state), nonceHash: sha256(nonce), expiresAt: new Date(T0.getTime() - 1) });
    expect(await consumeAttempt(state, nonce, T0)).toEqual({ ok: false, error: "expired_state" });
    expect(attempts.size).toBe(0);

    expect(await consumeAttempt("never-seen", nonce, T0)).toEqual({ ok: false, error: "invalid_state" });

    attempts.set(sha256(state), { state: sha256(state), nonceHash: sha256(nonce), expiresAt: attemptExpiry(T0) });
    expect(await consumeAttempt(state, null, T0)).toEqual({ ok: false, error: "invalid_state" });
    expect(attempts.size).toBe(1);
  });
});

const identity = (overrides: Partial<HcaIdentity> = {}): HcaIdentity => ({
  id: "hca-1",
  email: "a@b.org",
  displayName: "A",
  verificationStatus: null,
  slackId: null,
  shipTo: null,
  hasAddress: null,
  ...overrides,
});

describe("bindIdentity", () => {
  beforeEach(() => {
    personByHcaId = null;
    personByEmail = null;
    bannedAtAfter = null;
    openBans = [];
    updateManyCount = 1;
    transactions = 0;
    linkWhere.length = 0;
    personWrites.length = 0;
  });

  test("links in a transaction with a conditional update on hcaId, bannedAt and email", async () => {
    personByEmail = { id: "p1", hcaId: null, bannedAt: null };
    expect(await bindIdentity(identity(), T0)).toEqual({ personId: "p1" });
    expect(transactions).toBe(1);
    expect(linkWhere).toHaveLength(1);
    expect(linkWhere[0]).toMatchObject({ id: "p1", hcaId: null, bannedAt: null, email: "a@b.org" });
  });

  test("refuses a concurrent link that changed the row instead of overwriting it", async () => {
    personByEmail = { id: "p1", hcaId: null, bannedAt: null };
    updateManyCount = 0;
    expect(await bindIdentity(identity(), T0)).toEqual({ error: "server_error" });
  });

  test("an active ban refuses sign-in; an expired one is released before binding", async () => {
    const bannedAt = new Date("2026-11-01T00:00:00Z");
    personByEmail = { id: "p1", hcaId: null, bannedAt };
    bannedAtAfter = bannedAt;
    openBans = [{ id: "ban-1", liftedAt: null, expiresAt: new Date("2026-12-01T00:00:00Z") }];
    expect(await bindIdentity(identity(), T0)).toEqual({ error: "account_closed" });
    expect(linkWhere).toHaveLength(0);

    openBans = [{ id: "ban-1", liftedAt: null, expiresAt: new Date("2026-11-02T00:00:00Z") }];
    expect(await bindIdentity(identity(), T0)).toEqual({ personId: "p1" });
    expect(linkWhere).toHaveLength(1);
  });

  test("re-checks bannedAt inside the transaction before handing back a person id", async () => {
    personByHcaId = { id: "p2", hcaId: "hca-1", bannedAt: null };
    bannedAtAfter = new Date("2026-11-19T00:00:00Z");
    expect(await bindIdentity(identity(), T0)).toEqual({ error: "account_closed" });
  });

  test("keeps only a yes or no for the address, and nothing while the scope is off", async () => {
    const before = process.env.LOADOUT_HCA_ADDRESS;
    try {
      process.env.LOADOUT_HCA_ADDRESS = "on";
      await bindIdentity(identity({ hasAddress: true }), T0);
      process.env.LOADOUT_HCA_ADDRESS = "";
      await bindIdentity(identity({ hasAddress: false }), T0);
    } finally {
      if (before === undefined) delete process.env.LOADOUT_HCA_ADDRESS;
      else process.env.LOADOUT_HCA_ADDRESS = before;
    }
    expect(personWrites.map((write) => (write as { hcaHasAddress?: boolean | null }).hcaHasAddress)).toEqual([true, null]);
  });

  test("does not write a birthday from the identity object", async () => {
    const identityWithUnusedBirthday = { ...identity(), birthday: "2010-05-05" };
    expect(await bindIdentity(identityWithUnusedBirthday, T0)).toEqual({ personId: "new-person" });
    expect(personWrites).toHaveLength(1);
    expect(personWrites[0]).not.toHaveProperty("birthday");
    expect(personWrites[0]).not.toHaveProperty("sealedBirthday");
  });

  test("stores the birthday and address only sealed, and only while their settings are on", async () => {
    const shipTo = { name: "Sam Lee", line1: "9 Lane", line2: null, city: "Oslo", region: null, postcode: "0150", country: "NO" };
    const from = identity({ birthday: "2010-05-05", shipTo, hasAddress: true });
    const saved = { key: testEnv.LOADOUT_PII_KEY, date: testEnv.LOADOUT_HCA_BIRTHDATE, address: testEnv.LOADOUT_HCA_ADDRESS };
    try {
      testEnv.LOADOUT_PII_KEY = "11".repeat(32);
      testEnv.LOADOUT_HCA_BIRTHDATE = "";
      testEnv.LOADOUT_HCA_ADDRESS = "";
      await bindIdentity(from, T0);
      testEnv.LOADOUT_HCA_BIRTHDATE = "on";
      testEnv.LOADOUT_HCA_ADDRESS = "on";
      await bindIdentity(from, T0);
      testEnv.LOADOUT_PII_KEY = "";
      await bindIdentity(from, T0);
    } finally {
      testEnv.LOADOUT_PII_KEY = saved.key;
      testEnv.LOADOUT_HCA_BIRTHDATE = saved.date;
      testEnv.LOADOUT_HCA_ADDRESS = saved.address;
    }
    const [off, on, noKey] = personWrites as Array<Record<string, unknown>>;
    for (const write of [off, noKey]) {
      expect(write).not.toHaveProperty("sealedBirthday");
      expect(write).not.toHaveProperty("sealedAddress");
    }
    expect(String(on!.sealedBirthday)).toStartWith("enc:v1:");
    expect(String(on!.sealedAddress)).toStartWith("enc:v1:");
    expect(JSON.stringify(personWrites)).not.toContain("2010-05-05");
    expect(JSON.stringify(personWrites)).not.toContain("9 Lane");
  });

  test("seals a plain birthday left from before and clears it", async () => {
    const saved = testEnv.LOADOUT_PII_KEY;
    try {
      testEnv.LOADOUT_PII_KEY = "11".repeat(32);
      personByHcaId = { id: "p2", hcaId: "hca-1", bannedAt: null, birthday: new Date("2009-03-04T00:00:00.000Z") } as PersonRow;
      await bindIdentity(identity(), T0);
    } finally {
      testEnv.LOADOUT_PII_KEY = saved;
    }
    expect(personWrites[0]).toMatchObject({ birthday: null });
    expect(String(personWrites[0]!.sealedBirthday)).toStartWith("enc:v1:");
  });
});

describe("hackclub start route", () => {
  beforeEach(() => {
    hits.clear();
    attempts.clear();
    setProductionHcaEnv({ HCA_CLIENT_ID: "test-client" });
  });

  test("applies the DB rate limiter before startAttempt and returns 429 with rate-limit headers", async () => {
    for (let i = 0; i < 10; i++) {
      expect((await GET(startRequest("203.0.113.7"))).status).toBe(303);
    }
    const limited = await GET(startRequest("203.0.113.7"));
    // A throttled sign-in is a browser navigation, so it gets the friendly sign-in error page rather than raw JSON.
    expect(limited.status).toBe(303);
    expect(limited.headers.get("location")).toContain("error=throttled");
    expect(limited.headers.get("X-RateLimit-Limit")).toBe("10");
    expect(limited.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(limited.headers.get("Retry-After")).toBeTruthy();
    // The rejected request never called startAttempt: only the ten allowed ones wrote LoginAttempt rows.
    expect(attempts.size).toBe(10);
  });
});

describe("Hack Club Auth configuration failures", () => {
  beforeEach(() => {
    setProductionHcaEnv();
    attempts.clear();
    hits.clear();
  });

  test.each([
    ["client id", { HCA_CLIENT_ID: undefined }],
    ["client secret", { HCA_CLIENT_SECRET: undefined }],
    ["registered callback", { HCA_REDIRECT_URI: undefined }],
    ["database", { DATABASE_URL: undefined }],
  ] as const)("keeps sign-in disabled when the %s is missing", async (_label, missing) => {
    setProductionHcaEnv(missing);
    const response = await GET(startRequest("203.0.113.9"));
    const location = new URL(response.headers.get("location") ?? "https://invalid.test");
    expect(response.status).toBe(303);
    expect(location.pathname).toBe("/dashboard/sign-in");
    expect(location.searchParams.get("error")).toBe("not_configured");
    expect(location.hostname).toBe("loadout.test");
  });

  test("rejects a callback host mismatch without redirecting to HCA", async () => {
    setProductionHcaEnv({ HCA_REDIRECT_URI: "https://other.test/api/auth/hackclub/callback" });
    const response = await GET(startRequest("203.0.113.10"));
    const location = new URL(response.headers.get("location") ?? "https://invalid.test");
    expect(location.searchParams.get("error")).toBe("not_configured");
    expect(location.hostname).toBe("loadout.test");
    expect(location.hostname).not.toBe("auth.hackclub.com");
    expect(attempts.size).toBe(0);
  });

  test("does not fall back to a request or localhost origin for a production callback error", async () => {
    setProductionHcaEnv({
      HCA_CLIENT_ID: undefined,
      HCA_REDIRECT_URI: undefined,
      NEXT_PUBLIC_LOADOUT_SITE_URL: undefined,
    });
    const response = await callback(new Request(
      "http://localhost:3010/api/auth/hackclub/callback?code=private-code&state=private-state",
    ));
    expect(response.status).toBe(503);
    expect(response.headers.get("location")).toBeNull();
    expect(await response.text()).toContain("Sign-in is not configured");
  });
});

describe("Hack Club Auth callback route", () => {
  beforeEach(() => {
    setProductionHcaEnv();
    attempts.clear();
    hits.clear();
    createdSessions.length = 0;
  });

  test("completes a PKCE sign-in through a fake provider using one exact redirect URI", async () => {
    const previousFetch = globalThis.fetch;
    const seenTokenRequests: URLSearchParams[] = [];
    try {
      globalThis.fetch = fetchStub(async (input, init) => {
        const url = new URL(String(input));
        if (url.pathname === "/oauth/token") {
          const body = new URLSearchParams(String(init?.body ?? ""));
          seenTokenRequests.push(body);
          return new Response(JSON.stringify({ access_token: "fake-provider-access-token" }), { status: 200 });
        }
        if (url.pathname === "/api/v1/me") {
          expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer fake-provider-access-token");
          return new Response(JSON.stringify({ identity: {
            id: "fake-hca-id",
            primary_email: "builder@example.org",
            first_name: "Build",
            last_name: "Test",
          } }), { status: 200 });
        }
        throw new Error("Unexpected fake provider request");
      });

      const started = await startedSignIn();
      const expectedChallenge = Buffer.from(await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(started.verifier),
      )).toString("base64url");
      expect(started.authorizeUrl.origin + started.authorizeUrl.pathname).toBe("https://auth.hackclub.com/oauth/authorize");
      expect(started.authorizeUrl.searchParams.get("redirect_uri")).toBe(CALLBACK_URI);
      expect(started.authorizeUrl.searchParams.get("code_challenge_method")).toBe("S256");
      expect(started.authorizeUrl.searchParams.get("code_challenge")).toBe(expectedChallenge);
      expect(started.authorizeUrl.searchParams.get("nonce")).toBe(started.nonce);
      expect(started.authorizeUrl.searchParams.get("scope")).toBe("openid profile");
      const setCookies = started.response.headers.get("set-cookie") ?? "";
      expect(setCookies).toContain(`${PKCE_COOKIE}=${started.verifier}`);
      expect(setCookies).toContain("HttpOnly");
      expect(setCookies).toContain("Secure");
      expect(setCookies.toLowerCase()).toContain("samesite=lax");
      expect(setCookies).toContain("Path=/api/auth/hackclub/callback");
      expect([...attempts.values()][0]).not.toHaveProperty("codeVerifier");
      const response = await callback(callbackRequest({
        state: started.state,
        nonce: started.nonce,
        verifier: started.verifier,
        code: "fake-auth-code",
      }));
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe("https://loadout.test/dashboard");
      expect(seenTokenRequests).toHaveLength(1);
      expect(seenTokenRequests[0]?.get("redirect_uri")).toBe(CALLBACK_URI);
      expect(seenTokenRequests[0]?.get("code")).toBe("fake-auth-code");
      expect(seenTokenRequests[0]?.get("code_verifier")).toBe(started.verifier);
      expect(createdSessions).toHaveLength(1);
      const replayed = await callback(callbackRequest({
        state: started.state,
        nonce: started.nonce,
        verifier: started.verifier,
        code: "fake-auth-code",
      }));
      expect(new URL(replayed.headers.get("location") ?? "https://invalid.test").searchParams.get("error"))
        .toBe("invalid_state");
      expect(seenTokenRequests).toHaveLength(1);
      expect(createdSessions).toHaveLength(1);
    } finally {
      globalThis.fetch = previousFetch;
    }
  });

  test("keeps PKCE and the OIDC nonce off unless the feature flag is explicitly enabled", async () => {
    setProductionHcaEnv({ HCA_PKCE_ENABLED: undefined });
    const started = await startedSignIn();
    expect(started.authorizeUrl.searchParams.get("code_challenge")).toBeNull();
    expect(started.authorizeUrl.searchParams.get("nonce")).toBeNull();
    expect(started.verifier).toBe("");
  });

  test("rejects a callback from a browser with the wrong nonce cookie before contacting the provider", async () => {
    const previousFetch = globalThis.fetch;
    let providerCalls = 0;
    try {
      globalThis.fetch = fetchStub(async () => {
        providerCalls++;
        return new Response("unexpected", { status: 500 });
      });
      const started = await startedSignIn();
      const response = await callback(callbackRequest({
        state: started.state,
        nonce: "another-browser-nonce",
        verifier: started.verifier,
        code: "fake-auth-code",
      }));
      expect(new URL(response.headers.get("location") ?? "https://invalid.test").searchParams.get("error"))
        .toBe("invalid_state");
      expect(providerCalls).toBe(0);
      expect(attempts.size).toBe(1);
    } finally {
      globalThis.fetch = previousFetch;
    }
  });

  test("requires the short-lived verifier cookie when PKCE is enabled", async () => {
    const previousFetch = globalThis.fetch;
    let providerCalls = 0;
    try {
      globalThis.fetch = fetchStub(async () => {
        providerCalls++;
        return new Response("unexpected", { status: 500 });
      });
      const started = await startedSignIn();
      const response = await callback(callbackRequest({ state: started.state, nonce: started.nonce, code: "fake-auth-code" }));
      expect(new URL(response.headers.get("location") ?? "https://invalid.test").searchParams.get("error"))
        .toBe("invalid_state");
      expect(providerCalls).toBe(0);
    } finally {
      globalThis.fetch = previousFetch;
    }
  });

  test("provider denial consumes the state and does not exchange a code", async () => {
    const previousFetch = globalThis.fetch;
    let providerCalls = 0;
    try {
      globalThis.fetch = fetchStub(async () => {
        providerCalls++;
        return new Response("unexpected", { status: 500 });
      });
      const started = await startedSignIn();
      const response = await callback(callbackRequest({ state: started.state, nonce: started.nonce, error: "access_denied" }));
      expect(new URL(response.headers.get("location") ?? "https://invalid.test").searchParams.get("error")).toBe("denied");
      expect(providerCalls).toBe(0);
      expect(attempts.size).toBe(0);
    } finally {
      globalThis.fetch = previousFetch;
    }
  });

  test("token failures never put credentials, token values, or authorization codes in logs or redirects", async () => {
    const previousFetch = globalThis.fetch;
    const previousWarn = console.warn;
    const logged: string[] = [];
    const sentinels = ["test-client-secret-value", "fake-access-token", "fake-auth-code"];
    try {
      console.warn = (...args: unknown[]) => logged.push(args.map(String).join(" "));
      globalThis.fetch = fetchStub(async () => new Response(
        `${sentinels[0]} ${sentinels[1]} ${sentinels[2]}`,
        { status: 400 },
      ));
      const started = await startedSignIn();
      const response = await callback(callbackRequest({
        state: started.state,
        nonce: started.nonce,
        verifier: started.verifier,
        code: sentinels[2],
      }));
      const location = response.headers.get("location") ?? "";
      expect(location).toContain("error=token_failed");
      for (const sentinel of sentinels) {
        expect(location).not.toContain(sentinel);
        expect(logged.join(" ")).not.toContain(sentinel);
      }
    } finally {
      globalThis.fetch = previousFetch;
      console.warn = previousWarn;
    }
  });

  test("userinfo failures return a fixed error without exposing the access token or provider body", async () => {
    const previousFetch = globalThis.fetch;
    try {
      globalThis.fetch = fetchStub(async (input) => {
        const url = new URL(String(input));
        if (url.pathname === "/oauth/token") {
          return new Response(JSON.stringify({ access_token: "fake-access-token" }), { status: 200 });
        }
        return new Response("fake-access-token provider detail", { status: 503 });
      });
      const started = await startedSignIn();
      const response = await callback(callbackRequest({
        state: started.state,
        nonce: started.nonce,
        verifier: started.verifier,
        code: "fake-auth-code",
      }));
      const location = response.headers.get("location") ?? "";
      expect(location).toContain("error=identity_failed");
      expect(location).not.toContain("fake-access-token");
      expect(location).not.toContain("provider detail");
    } finally {
      globalThis.fetch = previousFetch;
    }
  });

  test("transport exceptions never put credentials, token values, or authorization codes in logs or redirects", async () => {
    const previousFetch = globalThis.fetch;
    const previousWarn = console.warn;
    const logged: string[] = [];
    const sentinels = ["test-client-secret-value", "fake-access-token", "fake-auth-code"];
    try {
      console.warn = (...args: unknown[]) => logged.push(args.map(String).join(" "));
      globalThis.fetch = fetchStub(async () => {
        throw new Error(sentinels.join(" "));
      });
      const started = await startedSignIn();
      const response = await callback(callbackRequest({
        state: started.state,
        nonce: started.nonce,
        verifier: started.verifier,
        code: sentinels[2],
      }));
      const location = response.headers.get("location") ?? "";
      expect(location).toContain("error=token_failed");
      for (const sentinel of sentinels) {
        expect(location).not.toContain(sentinel);
        expect(logged.join(" ")).not.toContain(sentinel);
      }
    } finally {
      globalThis.fetch = previousFetch;
      console.warn = previousWarn;
    }
  });

  test("expired and replayed callback state cannot open a session", async () => {
    const previousFetch = globalThis.fetch;
    let providerCalls = 0;
    try {
      globalThis.fetch = fetchStub(async () => {
        providerCalls++;
        return new Response("unexpected", { status: 500 });
      });
      const expiredState = "expired-state";
      const expiredNonce = "expired-nonce";
      attempts.set(sha256(expiredState), {
        state: sha256(expiredState),
        nonceHash: sha256(expiredNonce),
        expiresAt: new Date(Date.now() - 1),
      });
      const expired = await callback(callbackRequest({
        state: expiredState,
        nonce: expiredNonce,
        verifier: "expired-verifier",
        code: "fake-auth-code",
      }));
      expect(new URL(expired.headers.get("location") ?? "https://invalid.test").searchParams.get("error"))
        .toBe("expired_state");

      const unknown = await callback(callbackRequest({
        state: "unknown-state",
        nonce: "unknown-nonce",
        verifier: "unknown-verifier",
        code: "fake-auth-code",
      }));
      expect(new URL(unknown.headers.get("location") ?? "https://invalid.test").searchParams.get("error"))
        .toBe("invalid_state");
      expect(providerCalls).toBe(0);
      expect(createdSessions).toHaveLength(0);
    } finally {
      globalThis.fetch = previousFetch;
    }
  });
});
