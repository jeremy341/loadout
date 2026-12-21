import { afterAll, afterEach, expect, mock, test } from "bun:test";
import * as realHeaders from "next/headers";
import * as realImpersonation from "@/lib/platform/impersonation";
import * as realSession from "@/lib/platform/session";

const testEnv: Record<string, string | undefined> = process.env;
const jar = new Map<string, string>([[realSession.IMPERSONATION_COOKIE, "imp-token"]]);
mock.module("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined) }),
  headers: async () => new Headers(),
}));
mock.module("@/lib/platform/impersonation", () => ({ ...realImpersonation, endImpersonation: async () => undefined }));
mock.module("@/lib/platform/session", () => ({ ...realSession, destroySession: async () => undefined }));
afterAll(() => {
  mock.module("next/headers", () => realHeaders);
  mock.module("@/lib/platform/impersonation", () => realImpersonation);
  mock.module("@/lib/platform/session", () => realSession);
  mock.restore();
});

const previousDomain = testEnv.LOADOUT_IMPERSONATION_COOKIE_DOMAIN;
afterEach(() => {
  if (previousDomain === undefined) delete testEnv.LOADOUT_IMPERSONATION_COOKIE_DOMAIN;
  else testEnv.LOADOUT_IMPERSONATION_COOKIE_DOMAIN = previousDomain;
});

const { POST } = await import("./route");

test("signing out clears a Domain-scoped impersonation cookie with the same Domain it was set with", async () => {
  testEnv.LOADOUT_IMPERSONATION_COOKIE_DOMAIN = ".example.com";
  const request = new Request("https://app.example.com/api/auth/signout", {
    method: "POST",
    headers: { host: "app.example.com", origin: "https://app.example.com" },
  });

  const response = await POST(request);
  expect(response.status).toBe(303);
  const cleared = response.headers.getSetCookie().find((c) => c.startsWith(`${realSession.IMPERSONATION_COOKIE}=`));
  expect(cleared).toBeDefined();
  expect(cleared!.toLowerCase()).toContain("domain=example.com");
});
