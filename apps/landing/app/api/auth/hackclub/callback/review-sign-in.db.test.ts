// The review site's own sign-in, against a real database with a stand-in for Hack Club Auth. Skipped without DATABASE_URL.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/platform/db";
import { startAttempt } from "@/lib/platform/hca-actions";
import { openLegalName } from "@/lib/platform/legal-name";
import { GET } from "./route";

const RUN = `rsi${Date.now()}`;
const REVIEW = "review.localhost:3001";
const saved = { ...process.env };
const realFetch = globalThis.fetch;
let who = "";

describe.skipIf(!process.env.DATABASE_URL)("review sign-in", () => {
  beforeAll(() => {
    Object.assign(process.env, {
      HCA_CLIENT_ID: "test-client",
      HCA_CLIENT_SECRET: "test-secret",
      HCA_REVIEW_REDIRECT_URI: `http://${REVIEW}/api/auth/hackclub/callback`,
      SESSION_COOKIE_DOMAIN: "example.com",
      LOADOUT_SECURE_COOKIES: "true",
      LOADOUT_PII_KEY: "1".repeat(64),
      LOADOUT_HCA_ADDRESS: "",
      HCA_PKCE_ENABLED: "",
    });
    globalThis.fetch = (async (input: RequestInfo | URL) =>
      String(input).endsWith("/oauth/token")
        ? Response.json({ access_token: "t" })
        : Response.json({ identity: { id: `ident!${who}`, primary_email: `${who}@example.org`, first_name: "Ada", last_name: "Byron", verification_status: "verified" } })) as typeof fetch;
  });
  afterAll(async () => {
    globalThis.fetch = realFetch;
    process.env = saved;
    const people = await db().person.findMany({ where: { email: { startsWith: RUN } }, select: { id: true } });
    const ids = people.map((p) => p.id);
    await db().session.deleteMany({ where: { personId: { in: ids } } });
    await db().roleGrant.deleteMany({ where: { personId: { in: ids } } });
    await db().person.deleteMany({ where: { id: { in: ids } } });
  });

  async function signIn() {
    const { state, nonce } = await startAttempt();
    return GET(new Request(`http://${REVIEW}/api/auth/hackclub/callback?state=${state}&code=c`, { headers: { host: REVIEW, cookie: `${(await import("@/lib/platform/hca")).NONCE_COOKIE}=${nonce}` } }));
  }

  test("someone with no staff role gets no session", async () => {
    who = `${RUN}-builder`;
    const response = await signIn();
    expect(response.headers.get("location")).toBe(`http://${REVIEW}/login?error=not_staff`);
    expect(response.headers.get("set-cookie") ?? "").not.toContain("loadout_session=");
    expect(await db().person.count({ where: { email: `${who}@example.org` } })).toBe(0);
  });

  test("staff land on the review site with a cookie that stays on that host", async () => {
    who = `${RUN}-staff`;
    const person = await db().person.create({ data: { email: `${who}@example.org`, displayName: "Picked Name", hcaId: `ident!${who}`, roles: { create: { role: "reviewer" } } } });
    const response = await signIn();
    expect(response.headers.get("location")).toBe(`http://${REVIEW}/`);
    const cookie = response.headers.getSetCookie().find((c) => c.startsWith("loadout_session="))!;
    expect(cookie).not.toContain("Domain");
    const after = await db().person.findUniqueOrThrow({ where: { id: person.id } });
    // Signing in keeps the chosen name and stores the legal one sealed.
    expect(after.displayName).toBe("Picked Name");
    expect(after.legalName).not.toContain("Byron");
    expect(openLegalName(after.legalName)).toEqual({ first: "Ada", last: "Byron" });
  });
});
