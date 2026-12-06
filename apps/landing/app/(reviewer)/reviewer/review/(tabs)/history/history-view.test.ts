import { describe, expect, test } from "bun:test";
import type { ReviewAuditRow } from "@/reviewer-dash/lib/db";
import {
  checkStatus,
  detailsSummary,
  formatDuration,
  formatHours,
  noteSections,
  noteToBuilder,
  parseHistoryView,
  pickVerdict,
  selectHistory,
  showsChecks,
  unstructuredNote,
  verdictBadge,
} from "./history-view";

function audit(overrides: Partial<ReviewAuditRow>): ReviewAuditRow {
  return {
    id: 1, project_id: 1, user_id: "u1", reviewer: "Ada (UADA)", verdict: "approved", note: "", audit_note: "",
    claimed_hours: 4, approved_hours: 3, repo_opened: true, demo_opened: false, repo_seconds: 75, demo_seconds: 0,
    total_seconds: 75, created_at: "2026-01-01T00:00:00Z", player_name: "Builder", project_name: "Rivet",
    ...overrides,
  };
}

const rows = [
  audit({ id: 1, reviewer: "Ada (UADA)", verdict: "approved", audit_note: "NOTES:\nSolid", created_at: "2026-01-03T00:00:00Z" }),
  audit({ id: 2, reviewer: "Ada (UADA)", verdict: "banned", created_at: "2026-01-02T00:00:00Z" }),
  audit({ id: 3, reviewer: "Bo (UBO)", verdict: "approved", created_at: "2026-01-01T00:00:00Z" }),
  audit({ id: 4, reviewer: "Unlabelled", verdict: "reverted", created_at: "2026-01-04T00:00:00Z" }),
];

describe("review history selection", () => {
  test("defaults to the verdicts view, newest first, with every reviewer and verdict", () => {
    const selection = selectHistory(rows, {});
    expect(selection.filters).toEqual({ reviewer: "", verdict: "", sort: "date", dir: "desc", view: "verdicts" });
    expect(selection.rows.map((row) => row.id)).toEqual([4, 1, 2, 3]);
    expect(selection.verdictKeys).toEqual(["approved", "banned", "reverted"]);
    expect(selection.reviewerOptions).toEqual([
      ["UADA", { label: "Ada", count: 2 }],
      ["UBO", { label: "Bo", count: 1 }],
    ]);
    expect(selection.selected).toBeNull();
  });

  test("the notes view keeps only rows with an audit note", () => {
    expect(selectHistory(rows, { view: "notes" }).rows.map((row) => row.id)).toEqual([1]);
    expect(parseHistoryView("notes")).toBe("notes");
    expect(parseHistoryView(["notes"])).toBe("verdicts");
    expect(parseHistoryView("anything")).toBe("verdicts");
  });

  test("one reviewer selects their rows and totals; an unknown reviewer or verdict falls back to all", () => {
    const one = selectHistory(rows, { reviewer: "UADA", verdict: "banned" });
    expect(one.filters).toMatchObject({ reviewer: "UADA", verdict: "banned" });
    expect(one.rows.map((row) => row.id)).toEqual([2]);
    expect(one.selected?.label).toBe("Ada");
    expect(one.selected?.summary.reviews).toBe(2);

    const unknown = selectHistory(rows, { reviewer: "UNOPE", verdict: "nope", sort: "bad", dir: "bad" });
    expect(unknown.filters).toEqual({ reviewer: "", verdict: "", sort: "date", dir: "desc", view: "verdicts" });
    expect(unknown.rows).toHaveLength(4);
    expect(unknown.selected).toBeNull();
    expect(pickVerdict(["approved"], ["approved"])).toBe("");
  });
});

describe("review history details", () => {
  test("splits the audit note into labelled sections and falls back to the raw text", () => {
    const structured = audit({ audit_note: "TECHNICAL FEATURES:\nHandles retries\n\nNOTES:\nWorth a look" });
    const sections = noteSections(structured.audit_note);
    expect(sections.map((section) => [section.label, section.text])).toEqual([
      ["Technical features", "Handles retries"],
      ["Additional notes", "Worth a look"],
    ]);
    expect(unstructuredNote(structured, sections)).toBeNull();

    const plain = audit({ audit_note: "Looked fine" });
    expect(unstructuredNote(plain, noteSections(plain.audit_note))).toBe("Looked fine");
    expect(unstructuredNote(audit({ audit_note: "  " }), [])).toBeNull();
  });

  test("labels the disclosure, the checks and the builder note", () => {
    expect(detailsSummary(audit({ audit_note: "NOTES:\nx" }))).toBe("Notes and checks");
    expect(detailsSummary(audit({ audit_note: " " }))).toBe("Details");
    expect(showsChecks(audit({ verdict: "reverted" }))).toBe(false);
    expect(showsChecks(audit({ verdict: "approved" }))).toBe(true);
    expect(checkStatus(true, 75)).toBe("opened, 1m 15s");
    expect(checkStatus(false, 75)).toBe("never opened");
    expect(noteToBuilder(audit({ note: "  " }))).toBeNull();
    expect(noteToBuilder(audit({ note: "Please add a demo" }))).toBe("Please add a demo");
  });

  test("formats hours, durations and verdict badges", () => {
    expect(formatHours(null)).toBe("—");
    expect(formatHours("abc")).toBe("—");
    expect(formatHours(2.456)).toBe("2.46h");
    expect(formatDuration(59.6)).toBe("1m 0s");
    expect(formatDuration(12)).toBe("12s");
    expect(verdictBadge("needs_changes")).toEqual({ label: "Sent back", tone: "warning" });
    expect(verdictBadge("mystery")).toEqual({ label: "mystery", tone: "neutral" });
  });
});
