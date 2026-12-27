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
});
