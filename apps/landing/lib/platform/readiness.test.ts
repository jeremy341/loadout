import { describe, expect, test } from "bun:test";
import { createReadinessResponse, migrationsApplied } from "./readiness";

const configuredAuth = {
  HCA_CLIENT_ID: "client-id-value",
  HCA_CLIENT_SECRET: "client-secret-value",
  HCA_REDIRECT_URI: "https://loadout.example/api/auth/hackclub/callback",
  LOADOUT_REVIEW_HOST: "review.loadout.example",
  CRON_SECRET: "cron-secret-value",
};

describe("release readiness contract", () => {
  test("reports ready only when database, migrations, auth, and Docs all pass", async () => {
    const response = createReadinessResponse({ database: true, migrations: true, docs: true }, configuredAuth);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      checks: { database: "ok", migrations: "ok", auth: { status: "ok", missing: [] }, docs: "ok" },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  test("returns 503 with failed checks and names only, never configured values", async () => {
    const response = createReadinessResponse(
      { database: false, migrations: false, docs: false },
      { HCA_CLIENT_ID: "private-client-id", HCA_CLIENT_SECRET: "private-client-secret" },
    );
    const body = await response.text();
    expect(response.status).toBe(503);
    expect(body).toContain("HCA_REDIRECT_URI");
    expect(body).toContain("LOADOUT_REVIEW_HOST");
    expect(body).toContain("CRON_SECRET");
    expect(body).not.toContain("private-client-id");
    expect(body).not.toContain("private-client-secret");
  });

  test("requires the applied migrations to match the release migration set", () => {
    expect(migrationsApplied(["20260101_first", "20260102_second"], ["20260101_first", "20260102_second"])).toBe(true);
    expect(migrationsApplied(["20260101_first", "20260102_second"], ["20260101_first"])).toBe(false);
    expect(migrationsApplied(["20260101_first"], ["20260101_first", "20260102_newer"])).toBe(false);
    expect(migrationsApplied([], [])).toBe(false);
  });
});
