// The gate unlock a sponsor password gives ends with the guest account. Needs a database.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/platform/db";
import { hasPlatformUnlockCookie, PLATFORM_GATE_COOKIE, platformGateToken } from "@/lib/platform/platform-gate";
import { SPONSOR_EMAIL_DOMAIN, SPONSOR_TTL_MS } from "@/lib/platform/sponsor-login";
import { POST } from "./route";

const env: Record<string, string | undefined> = process.env;
const NAMES = ["LOADOUT_PLATFORM_PASSWORD", "LOADOUT_SPONSOR_PASSWORD"] as const;
const saved = Object.fromEntries(NAMES.map((name) => [name, env[name]]));
const SPONSOR = "test-only-sponsor-password";
const TTL = SPONSOR_TTL_MS / 1000;
const WEEK = 7 * 24 * 60 * 60;
const started = new Date();
const nowSeconds = () => Math.floor(Date.now() / 1000);

async function signIn(gateCookie?: string) {
  const response = await POST(
    new Request("http://localhost/api/auth/sponsor", {
      method: "POST",
      headers: {
        origin: "http://localhost",
        "content-type": "application/x-www-form-urlencoded",
        ...(gateCookie ? { cookie: `${PLATFORM_GATE_COOKIE}=${gateCookie}` } : {}),
      },
      body: new URLSearchParams({ password: SPONSOR }).toString(),
    }),
  );
  expect(response.status).toBe(303);
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith(`${PLATFORM_GATE_COOKIE}=`)) ?? null;
  return cookie ? { token: decodeURIComponent(cookie.split(";")[0].slice(PLATFORM_GATE_COOKIE.length + 1)), maxAge: Number(/Max-Age=(\d+)/i.exec(cookie)?.[1]) } : null;
}

// Whether the server still accepts a token this many seconds from now.
function acceptedAfter(token: string, seconds: number): boolean {
  const real = Date.now;
  Date.now = () => real() + seconds * 1000;
  try {
    return hasPlatformUnlockCookie(token);
  } finally {
    Date.now = real;
  }
}

describe.skipIf(!process.env.DATABASE_URL)("sponsor sign-in behind the platform gate", () => {
  beforeAll(() => {
    env.LOADOUT_PLATFORM_PASSWORD = "test-only-platform-password";
    env.LOADOUT_SPONSOR_PASSWORD = SPONSOR;
  });

  afterAll(async () => {
    for (const name of NAMES) {
      if (saved[name] === undefined) delete env[name];
      else env[name] = saved[name];
    }
    await db().person.deleteMany({ where: { email: { endsWith: `@${SPONSOR_EMAIL_DOMAIN}` }, createdAt: { gte: started } } });
  });

  test("the unlock ends when the guest account does, on the server too", async () => {
    const gate = await signIn();
    expect(gate?.maxAge).toBe(TTL);
    expect(acceptedAfter(gate?.token ?? "", TTL - 60)).toBe(true);
    expect(acceptedAfter(gate?.token ?? "", TTL + 60)).toBe(false);
  });

  test("a longer unlock from the platform password is left alone", async () => {
    expect(await signIn(platformGateToken(process.env, nowSeconds() - 60))).toBeNull();
  });

  test("an unlock that would end sooner, or that is not valid, is replaced", async () => {
    const nearlyOver = platformGateToken(process.env, nowSeconds() - WEEK + 60);
    expect((await signIn(nearlyOver))?.maxAge).toBe(TTL);
    expect((await signIn("123.forged"))?.maxAge).toBe(TTL);
  });
});
