import { describe, expect, test } from "bun:test";
import { startOAuthAttempt } from "./oauth-data";

describe("Hackatime consent attempts", () => {
  test("refuses to create an authorization attempt without explicit consent", async () => {
    expect(await startOAuthAttempt("person-id", false, false)).toEqual({ ok: false, code: "consent-required" });
  });
});
