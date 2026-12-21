import { afterAll, describe, expect, mock, test } from "bun:test";
import * as realDb from "@/lib/platform/db";
import * as realGate from "@/lib/platform/platform-gate";
import * as realRateLimit from "@/lib/platform/rate-limit-db";

// The public queue route against a fake database that applies the status filter the route sends, so a status the route stops asking for
// drops out of the answer.
type Row = { seq: number; title: string; track: string | null; status: string; submittedAt: Date; firstShippedAt: Date | null; isUpdate: boolean; owner: { handle: string } };
const shipped = new Date("2026-12-01T10:30:00Z");
const row = (seq: number, status: string, track: string | null = "Tools"): Row => ({ seq, title: `Ship ${seq}`, track, status, submittedAt: shipped, firstShippedAt: shipped, isUpdate: false, owner: { handle: `b${seq}` } });
let projects: Row[] = [];
let unlocked = true;
let limitChecks = 0;

mock.module("@/lib/platform/platform-gate", () => ({ ...realGate, hasPlatformUnlock: async () => unlocked }));
mock.module("@/lib/platform/rate-limit-db", () => ({
  ...realRateLimit,
  checkLimit: async () => {
    limitChecks += 1;
    return { ok: true };
  },
}));
mock.module("@/lib/platform/db", () => ({
  ...realDb,
  db: () => ({
    project: { findMany: async ({ where }: { where: { status: { in: string[] } } }) => projects.filter((project) => where.status.in.includes(project.status)) },
    auditEvent: { findMany: async () => [] },
  }),
}));

const { GET } = await import("./route");

afterAll(() => {
  mock.module("@/lib/platform/platform-gate", () => realGate);
  mock.module("@/lib/platform/rate-limit-db", () => realRateLimit);
  mock.module("@/lib/platform/db", () => realDb);
  mock.restore();
});

type Queue = { waiting: { id: number }[]; final_checks_count: number };
const ask = async () => ((await (await GET(new Request("https://loadout.example/api/review/queue"))).json()) as { queues: { software: Queue; hardware: Queue } });

describe("the public review queue", () => {
  test("first-review rows are listed; a ship past first review is only counted", async () => {
    projects = [row(1, "submitted"), row(2, "in-review"), row(3, "second-pass"), row(4, "fraud-review"), row(5, "second-pass", "Hardware"), row(6, "draft"), row(7, "approved")];
    const { queues } = await ask();
    expect(queues.software.waiting.map((entry) => entry.id)).toEqual([1, 2]);
    // fraud-review is a ship that passed first review and waits for its final checks, like second-pass.
    expect(queues.software.final_checks_count).toBe(2);
    expect(queues.hardware.final_checks_count).toBe(1);
  });

  // The page read an always-empty final_checks list and showed "Final checks: 0". The count is the only thing the route publishes.
  test("final checks are published as a count only, with no list and no names", async () => {
    projects = [row(3, "second-pass"), row(4, "fraud-review", "Hardware"), row(5, "submitted")];
    const body = await (await GET(new Request("https://loadout.example/api/review/queue"))).json();
    for (const kind of ["software", "hardware"]) {
      expect(Object.keys(body.queues[kind]).sort()).toEqual(["final_checks_count", "waiting"]);
      expect(typeof body.queues[kind].final_checks_count).toBe("number");
    }
    expect(body.queues.software.final_checks_count).toBe(1);
    expect(body.queues.hardware.final_checks_count).toBe(1);
    expect(JSON.stringify(body)).not.toContain("Ship 3");
    expect(JSON.stringify(body)).not.toContain("Ship 4");
  });
});

describe("the platform gate", () => {
  // With LOADOUT_PLATFORM_PASSWORD set the /review-queue page is gated, and the proxy skips /api, so the route checks the unlock
  // itself.
  test("while the gate is locked, the queue data answers 404 without reading anything", async () => {
    unlocked = false;
    limitChecks = 0;
    try {
      const response = await GET(new Request("https://loadout.example/api/review/queue"));
      expect(response.status).toBe(404);
      expect(limitChecks).toBe(0);
    } finally {
      unlocked = true;
    }
  });
});
