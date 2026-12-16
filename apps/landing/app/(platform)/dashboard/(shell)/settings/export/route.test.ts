import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import * as realAudit from "@/lib/platform/audit";
import * as realDb from "@/lib/platform/db";
import * as realPrivacyData from "@/lib/platform/privacy-data";
import * as realRateLimit from "@/lib/platform/rate-limit-db";
import * as realSession from "@/lib/platform/session";

// "Download my data" while a staff member is acting as the builder. Impersonation is read-only by default (canWriteAsViewer), like
// every other Settings control: staff may look, but not take a copy of the builder's personal data or spend the builder's two
// downloads a day. With LOADOUT_IMPERSONATION_WRITES=1 the download works and the audit row names the staff member.
type TestViewer = { id: string; impersonation?: { id: string; actorId: string; actorName: string } };
let viewer: TestViewer | null = null;
let limitChecks = 0;
let builds = 0;
const audits: { actorId: string; targetId: string }[] = [];

// The real canWriteAsViewer runs; only the viewer, the rate limit, the export and the audit write are fake.
mock.module("@/lib/platform/session", () => ({ ...realSession, readViewer: async () => viewer }));
mock.module("@/lib/platform/rate-limit-db", () => ({
  ...realRateLimit,
  checkLimit: async () => {
    limitChecks += 1;
    return { ok: true, limit: 2, remaining: 1, resetAt: new Date(0) };
  },
}));
mock.module("@/lib/platform/privacy-data", () => ({
  ...realPrivacyData,
  buildExport: async () => {
    builds += 1;
    return { format: "loadout-export" };
  },
}));
mock.module("@/lib/platform/audit", () => ({
  ...realAudit,
  recordAudit: async (_client: unknown, event: { actorId: string; targetId: string }) => {
    audits.push({ actorId: event.actorId, targetId: event.targetId });
  },
}));
mock.module("@/lib/platform/db", () => ({ ...realDb, db: () => ({}) }));

const { GET } = await import("./route");

const writesBefore = process.env.LOADOUT_IMPERSONATION_WRITES;
afterAll(() => {
  if (writesBefore === undefined) delete process.env.LOADOUT_IMPERSONATION_WRITES;
  else process.env.LOADOUT_IMPERSONATION_WRITES = writesBefore;
  mock.module("@/lib/platform/session", () => realSession);
  mock.module("@/lib/platform/rate-limit-db", () => realRateLimit);
  mock.module("@/lib/platform/privacy-data", () => realPrivacyData);
  mock.module("@/lib/platform/audit", () => realAudit);
  mock.module("@/lib/platform/db", () => realDb);
  mock.restore();
});

const STAFF = { id: "imp-1", actorId: "staff-1", actorName: "Staff" };

describe("settings data export", () => {
  beforeEach(() => {
    delete process.env.LOADOUT_IMPERSONATION_WRITES;
    viewer = null;
    limitChecks = 0;
    builds = 0;
    audits.length = 0;
  });

  test("the builder downloads their own data and the download is audited as theirs", async () => {
    viewer = { id: "builder" };
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toContain("attachment");
    expect(builds).toBe(1);
    expect(audits).toEqual([{ actorId: "builder", targetId: "builder" }]);
  });

  test("a read-only impersonation is refused before it spends the builder's allowance or builds anything", async () => {
    viewer = { id: "builder", impersonation: STAFF };
    const response = await GET();
    expect(response.status).toBe(403);
    expect(await response.text()).toBe("Impersonated sessions are read-only.");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(limitChecks).toBe(0);
    expect(builds).toBe(0);
    expect(audits).toEqual([]);
  });

  test("with impersonation writes switched on, the download works and the audit names the staff member", async () => {
    process.env.LOADOUT_IMPERSONATION_WRITES = "1";
    viewer = { id: "builder", impersonation: STAFF };
    const response = await GET();
    expect(response.status).toBe(200);
    expect(audits).toEqual([{ actorId: "staff-1", targetId: "builder" }]);
  });

  test("no session is the plain 404", async () => {
    const response = await GET();
    expect(response.status).toBe(404);
    expect(limitChecks).toBe(0);
  });
});
