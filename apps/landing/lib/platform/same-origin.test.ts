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
