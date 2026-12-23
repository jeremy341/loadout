import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReviewDetailTabs } from "../app/_components/ReviewDetailTabs";
import { computeClaimedHours, hoursAndMinutes, hoursCut } from "./hours";
import type { JournalRow } from "./db";

const entry = (hours: number, approved: number | null): JournalRow => ({
  id: 1,
  project_id: 100001,
  user_id: "cmnotaseededaccount",
  title: "Parser work",
  content: "Wrote the parser.",
  hours,
  approved_hours: approved,
  deflation_reason: null,
  created_at: "2026-12-01T10:00:00.000Z",
  edited_at: null,
});

const journalsTab = (journals: JournalRow[]) =>
  renderToStaticMarkup(
    createElement(ReviewDetailTabs, {
      projectId: 100001,
      commits: { repo: null, commits: [], hasMore: false, error: null },
      journals,
      contributorNames: {},
      reviewAudits: [],
      yswsShips: [],
      yswsArchiveStatus: "unavailable",
      yswsImport: null,
      hackatimeReports: [],
      lapses: [],
      repoUrl: null,
      usedAi: false,
      aiNotes: null,
      canViewAiTime: false,
    }),
  );

describe("quarter hours on the ship screen", () => {
  test("a 1.25h entry kept in full is not shown as lowered", () => {
    const html = journalsTab([entry(1.25, 1.25)]);
    expect(html).toContain("1.25h claimed");
    expect(html).not.toContain("line-through");
    expect(html).not.toContain("1.3h");
    expect(html).toContain('value="1.25"');
    expect(html).toContain('step="0.01"');
    expect(html).not.toContain("Why lower this entry");
  });

  test("a real cut is still shown", () => {
    const html = journalsTab([entry(1.25, 1)]);
    expect(html).toContain("line-through");
    expect(html).toContain("1h credited");
  });

  test("minutes compare whole, so a third of an hour kept in full is not a cut", () => {
    expect(hoursCut(20 / 60, 20 / 60)).toBe(false);
    expect(hoursCut(0.33, 20 / 60)).toBe(false);
    expect(hoursCut(1.25, 1)).toBe(true);
    expect(hoursCut(1.25, null)).toBe(false);
  });

  test("the header shows 1h 15m, not 1h 18m", () => {
    const hours = computeClaimedHours({ hackatimeSeconds: 0, journals: [{ hours: 1.25 }], exact: true });
    expect(hoursAndMinutes(hours)).toBe("1h 15m");
    expect(hoursAndMinutes(1.9999)).toBe("2h");
  });
});
