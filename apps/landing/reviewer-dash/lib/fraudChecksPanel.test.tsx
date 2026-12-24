import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import * as checks from "@/lib/platform/fraud/checks";
import type { CheckRow } from "@/lib/platform/fraud/checks";
import { runDoubleDipCheck } from "@/lib/platform/fraud/double-dip-data";
import * as flags from "@/lib/platform/fraud/evidence-flags-data";

const realChecks = { ...checks };
const realFlags = { ...flags };
let rows: CheckRow[] = [];
const row = (kind: string, detail: Record<string, unknown>, summary: string): CheckRow => ({ id: kind, projectId: "p1", kind, status: "cleared", score: null, summary, detail, checkedAt: new Date("2026-12-20T09:30:00Z") });
const archive = process.env.LOADOUT_YSWS_ARCHIVE_URL;

beforeAll(() => {
  delete process.env.LOADOUT_YSWS_ARCHIVE_URL;
  mock.module("@/lib/platform/fraud/checks", () => ({ ...realChecks, shipChecksForSeq: async () => ({ current: rows, earlier: [] }) }));
  mock.module("@/lib/platform/fraud/evidence-flags-data", () => ({ ...realFlags, shipFlags: async () => [] }));
});

afterAll(() => {
  if (archive !== undefined) process.env.LOADOUT_YSWS_ARCHIVE_URL = archive;
  mock.module("@/lib/platform/fraud/checks", () => realChecks);
  mock.module("@/lib/platform/fraud/evidence-flags-data", () => realFlags);
});

async function panel(showScores = false) {
  const { FraudChecksPanel } = await import("../app/_components/FraudChecksPanel");
  return renderToStaticMarkup(await FraudChecksPanel({ projectId: 100001, showScores }));
}

describe("automated checks on a real ship", () => {
  test("a ship with no results names every check as not run", async () => {
    rows = [];
    const html = await panel();
    expect(html).toContain("Not run on this ship: AI pre-check, Double dip.");
    expect(html).not.toContain(">Clear<");
    expect(await panel(true)).toContain("Not run on this ship: AI pre-check, Automated review check, Time split check, Double dip.");
  });

  test("a result with a skipped part is partly checked, not clear", async () => {
    rows = [row("precheck", { skipped: ["README lookup"] }, "Pre-check: nothing required looks missing (skipped: README lookup).")];
    const html = await panel();
    expect(html).toContain("Partly checked");
    expect(html).toContain("skipped: README lookup");
    expect(html).not.toContain(">Clear<");
    expect(html).not.toContain("UTC UTC");
  });

  test("an older double-dip row written without the archive is partly checked and says why", async () => {
    rows = [row("double-dip", { skipped: [] }, "No earlier ship found for these links.")];
    const html = await panel();
    expect(html).toContain("Partly checked");
    expect(html).toContain("Not checked: YSWS archive not connected.");
  });

  test("a whole check still reads as clear", async () => {
    rows = [row("precheck", { skipped: [] }, "Pre-check: nothing required looks missing.")];
    const html = await panel();
    expect(html).toContain(">Clear<");
    expect(html).not.toContain("Partly checked");
  });
});

describe("the double-dip check without an archive", () => {
  test("records that the archive was not looked at", async () => {
    const written: { summary?: string | null; detail?: unknown }[] = [];
    const client = {
      project: {
        findUnique: async () => ({ id: "p1", title: "Loop", repoUrl: "https://github.com/rui/loop", demoUrl: null, owner: { id: "u1", displayName: "Rui", slackId: "U9X" }, collaborators: [] }),
        findMany: async () => [],
      },
      journalEntry: { groupBy: async () => [] },
      fraudCheck: { findFirst: async () => null, create: async ({ data }: { data: { summary?: string | null; detail?: unknown } }) => (written.push(data), data) },
    };
    const outcome = await runDoubleDipCheck("p1", { client: client as never, env: {} });
    expect(outcome).toEqual({ ok: true, status: "cleared" });
    expect(written[0]!.summary).toBe("No earlier ship found (YSWS archive not connected).");
    expect((written[0]!.detail as { skipped: string[] }).skipped).toEqual(["YSWS archive not connected"]);
  });
});
