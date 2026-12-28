import { describe, expect, test } from "bun:test";
import { sameOrigin } from "./same-origin";

describe("sameOrigin", () => {
  test("rejects a matching host with a different scheme", () => {
    const request = new Request("https://loadout.example/api/auth/signout", {
      method: "POST",
      headers: { host: "loadout.example", origin: "http://loadout.example" },
    });
    expect(sameOrigin(request, {})).toBe(false);
  });

  test("accepts review.localhost on a dev server, where request.url says localhost", () => {
    const send = (origin: string) => new Request("http://localhost:3001/api/tickets/1.2/reply", { method: "POST", headers: { host: "review.localhost:3001", origin } });
    expect(sameOrigin(send("http://review.localhost:3001"), {})).toBe(true);
    expect(sameOrigin(send("http://attacker.example"), {})).toBe(false);
    expect(sameOrigin(send("http://other.localhost:3001"), {})).toBe(false);
    expect(sameOrigin(send("http://review.localhost:3001"), { NODE_ENV: "production" })).toBe(false);
  });

  test("uses the trusted forwarded scheme when the app is behind a proxy", () => {
    const request = new Request("http://127.0.0.1:3001/api/auth/signout", {
      method: "POST",
      headers: {
        host: "loadout.example",
        origin: "https://loadout.example",
        "x-forwarded-proto": "https",
      },
    });
    expect(sameOrigin(request, { LOADOUT_TRUST_PROXY: "true" })).toBe(true);
    expect(sameOrigin(request, {})).toBe(false);
  });

  test("accepts the configured https addresses when the proxy reports http", () => {
    const env = { LOADOUT_TRUST_PROXY: "true", NEXT_PUBLIC_LOADOUT_SITE_URL: "https://loadout.example", LOADOUT_REVIEW_HOST: "review.loadout.example" };
    const send = (host: string, origin: string) =>
      new Request("http://127.0.0.1:3001/api/auth/signout", { method: "POST", headers: { host, origin, "x-forwarded-proto": "http" } });
    expect(sameOrigin(send("loadout.example", "https://loadout.example"), env)).toBe(true);
    expect(sameOrigin(send("review.loadout.example", "https://review.loadout.example"), env)).toBe(true);
    // Another configured address, a host that is not configured, and an untrusted proxy are all refused.
    expect(sameOrigin(send("loadout.example", "https://review.loadout.example"), env)).toBe(false);
    expect(sameOrigin(send("other.example", "https://other.example"), env)).toBe(false);
    expect(sameOrigin(send("loadout.example", "https://loadout.example"), { ...env, LOADOUT_TRUST_PROXY: "false" })).toBe(false);
  });
});
