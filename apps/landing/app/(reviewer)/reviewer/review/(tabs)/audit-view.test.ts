import { describe, expect, test } from "bun:test";
import type { ReviewAuditRow } from "@/reviewer-dash/lib/db";
import {
  checkStatus,
  formatDuration,
  formatHours,
  hoursLine,
  noteSections,
  noteToBuilder,
  selectAudits,
  unstructuredNote,
  verdictBadge,
} from "./audit-view";
import { showsChecks } from "@/reviewer-dash/lib/reviewStats";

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

describe("audit notes selection", () => {
  test("everyone shows only the rows with a note, in the order read", () => {
    const selection = selectAudits(rows, { sort: "project", dir: "asc" });
    expect(selection.filters).toEqual({ reviewer: "", sort: "project", dir: "asc" });
    expect(selection.rows.map((row) => row.id)).toEqual([1]);
    expect(selection.reviewerOptions).toEqual([
      ["UADA", { label: "Ada", count: 2 }],
      ["UBO", { label: "Bo", count: 1 }],
    ]);
    expect(selection.selected).toBeNull();
  });

  test("one reviewer shows every review they made, sorted, with totals", () => {
    const one = selectAudits(rows, { reviewer: "UADA", sort: "date", dir: "asc" });
    expect(one.rows.map((row) => row.id)).toEqual([2, 1]);
    expect(one.selected?.label).toBe("Ada");
    expect(one.selected?.summary.reviews).toBe(2);
  });

  test("an unknown reviewer or sort falls back", () => {
    const unknown = selectAudits(rows, { reviewer: "UNOPE", sort: "bad", dir: "bad" });
    expect(unknown.filters).toEqual({ reviewer: "", sort: "date", dir: "desc" });
    expect(unknown.selected).toBeNull();
  });
});

describe("audit row details", () => {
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

  test("labels the checks, the builder note and the hours", () => {
    expect(hoursLine(audit({ claimed_hours: 4, approved_hours: 3 }))).toBe("hours 4h to 3h");
    expect(hoursLine(audit({ claimed_hours: 4, approved_hours: 4 }))).toBe("4h credited as logged");
    expect(hoursLine(audit({ claimed_hours: 4, approved_hours: null }))).toBe("4h claimed");
    expect(hoursLine(audit({ verdict: "first_pass_approved", claimed_hours: 4, approved_hours: 4 }))).toBe("4h recommended as logged");
    for (const verdict of ["approved", "first_pass_approved", "needs_changes", "banned", "first_pass_banned", "ban_overturned"]) {
      expect(showsChecks(audit({ verdict }))).toBe(true);
    }
    for (const verdict of ["reverted", "unshipped", "sent_back", "ban_lifted", "hours_corrected"]) {
      expect(showsChecks(audit({ verdict }))).toBe(false);
    }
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
