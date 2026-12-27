// Coding sessions for the review desk, against the real database and a fake Hackatime. Run with DATABASE_URL exported and --isolate.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { encryptPII } from "@/lib/platform/pii-crypto";
import { db } from "../db";
import { HACKATIME_CONSENT_VERSION } from "./oauth";
import { loadProjectSpans, loadSessions } from "./review-evidence";

const RUN = `sessions-${Date.now().toString(36)}`;
const KEY = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";
const ENV = {
  HACKATIME_LINK_ENABLED: "on",
  HACKATIME_OAUTH_CLIENT_ID: "test-client",
  HACKATIME_OAUTH_CLIENT_SECRET: "test-secret",
  HACKATIME_OAUTH_AUTHORIZE_URL: "https://hackatime.example.test/oauth/authorize",
  HACKATIME_OAUTH_TOKEN_URL: "https://hackatime.example.test/oauth/token",
  HACKATIME_OAUTH_USERINFO_URL: "https://hackatime.example.test/oauth/me",
  HACKATIME_OAUTH_REDIRECT_URI: "https://loadout.example.test/api/auth/hackatime/callback",
  HACKATIME_OAUTH_USER_ID_FIELD: "id",
  HACKATIME_OAUTH_SCOPES: "profile read",
  HACKATIME_OAUTH_PKCE: "off",
  LOADOUT_PII_KEY: KEY,
};
const previous: Record<string, string | undefined> = {};

const now = new Date("2026-12-10T12:00:00Z");
const window = { from: new Date("2026-12-01T09:00:00Z"), to: new Date("2026-12-05T18:00:00Z") };
const at = (iso: string) => Date.parse(iso) / 1000;
const span = (from: string, to: string) => ({ start_time: at(from), end_time: at(to) });
const SPANS: Record<string, { start_time: number; end_time: number }[]> = {
  app: [
    span("2026-11-30T10:00:00Z", "2026-11-30T11:00:00Z"), // before the project
    span("2026-11-30T23:30:00Z", "2026-12-01T00:30:00Z"), // half inside
    span("2026-12-03T10:00:00Z", "2026-12-03T12:00:00Z"),
    span("2026-12-06T00:00:00Z", "2026-12-06T05:00:00Z"), // after the ship
  ],
  docs: [span("2026-12-05T22:00:00Z", "2026-12-05T22:10:00Z")],
  secret: [span("2026-12-03T10:00:00Z", "2026-12-03T20:00:00Z")],
};
const asked: string[] = [];
const hackatime = (async (url: string | URL | Request) => {
  const name = new URL(String(url)).searchParams.get("filter_by_project") ?? "";
  asked.push(name);
  return Response.json({ spans: SPANS[name] ?? [] });
}) as typeof globalThis.fetch;

let personId = "";
let projectId = "";

describe.skipIf(!process.env.DATABASE_URL)("coding sessions behind a ship", () => {
  beforeAll(async () => {
    for (const [key, value] of Object.entries(ENV)) {
      previous[key] = process.env[key];
      process.env[key] = value;
    }
    personId = (await db().person.create({ data: { email: `${RUN}@example.test`, displayName: "Sessions" } })).id;
    projectId = (await db().project.create({ data: { ownerId: personId, title: RUN } })).id;
    await db().hackatimeLink.create({
      data: { personId, hackatimeUserId: "42", accessTokenEncrypted: encryptPII("token"), consentedAt: now, consentVersion: HACKATIME_CONSENT_VERSION },
    });
    await db().hackatimeProject.createMany({ data: [{ personId, name: "app", projectId }, { personId, name: "docs", projectId }, { personId, name: "secret" }] });
  });

  afterAll(async () => {
    await db().project.deleteMany({ where: { ownerId: personId } });
    await db().person.deleteMany({ where: { id: personId } });
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  test("counts the spans in the ship's window, per mapped project, and never reads the others", async () => {
    asked.length = 0;
    expect(await loadSessions(personId, projectId, window, { fetch: hackatime }, now)).toEqual({
      ok: true,
      data: { total: 3, longestSeconds: 7200, byProject: { app: 2, docs: 1 } },
    });
    expect(asked.sort()).toEqual(["app", "docs"]);
  });

  test("the spans behind the commits still read the same people and projects", async () => {
    const read = await loadProjectSpans(projectId, [personId], { fetch: hackatime }, now);
    expect(read?.spans).toHaveLength(5);
    expect(await loadProjectSpans(projectId, [personId, "someone-unlinked"], { fetch: hackatime }, now)).toBeNull();
  });

  test("says why when Hackatime fails, the person is not linked or the link is off", async () => {
    const down = (async () => new Response("", { status: 503 })) as unknown as typeof globalThis.fetch;
    expect(await loadSessions(personId, projectId, window, { fetch: down }, now)).toMatchObject({ ok: false });
    expect(await loadSessions("nobody", projectId, window, { fetch: hackatime }, now)).toEqual({ ok: false, message: "This person has not linked Hackatime." });
    process.env.HACKATIME_LINK_ENABLED = "off";
    expect(await loadSessions(personId, projectId, window, { fetch: hackatime }, now)).toEqual({ ok: false, message: "Hackatime isn't connected on this site." });
    process.env.HACKATIME_LINK_ENABLED = "on";
  });
});
