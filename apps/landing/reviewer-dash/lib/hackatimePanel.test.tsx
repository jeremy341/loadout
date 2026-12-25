import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HackatimePanel, type SessionsState } from "../app/_components/HackatimePanel";
import { breakdownGroups, HackatimeBreakdown } from "../app/_components/HackatimeBreakdown";
import { emptyHackatimeReport, hackatimeSummaryText, hackatimeTimeText, sampleHackatimeReport, type HackatimeReport } from "./hackatimeEvidence";

test("says why, with no numeric total, when a person has no Hackatime data", () => {
  const html = renderToStaticMarkup(createElement(HackatimePanel, { report: emptyHackatimeReport() }));
  expect(html).toContain("Not connected");
  expect(html).toContain("Not linked");
  expect(html).not.toContain("0h");
  expect(html).not.toContain("0 sec");
});

const linked: HackatimeReport = { ...emptyHackatimeReport(), linked: true, projectNames: ["build"], syncStatus: "ok", lastSyncAt: "2026-12-08T10:30:00.000Z" };

test("names each kind of missing Hackatime time instead of a zero", () => {
  expect(hackatimeTimeText(undefined)).toBe("Not connected");
  expect(hackatimeTimeText({ ...linked, projectNames: [] })).toBe("No Hackatime project linked");
  expect(hackatimeTimeText({ ...linked, syncStatus: null, lastSyncAt: null })).toBe("Not synced yet");
  expect(hackatimeTimeText({ ...linked, syncStatus: "error" })).toBe("Last sync failed");
  expect(hackatimeTimeText(linked)).toBe("No time recorded");
  expect(hackatimeTimeText(emptyHackatimeReport(true))).toBe("No sample time");
});

test("shows a stored zero as 0m and short time in seconds", () => {
  expect(hackatimeTimeText({ ...linked, totalSeconds: 0 })).toBe("0m");
  expect(hackatimeTimeText({ ...linked, totalSeconds: 45 })).toBe("45s");
});

test("totals a team and says who is left out of the figure", () => {
  const person = (userId: string, report: HackatimeReport) => ({ userId, name: userId, report });
  expect(hackatimeSummaryText([person("a", { ...linked, totalSeconds: 3_600 }), person("b", { ...linked, totalSeconds: 1_200 })])).toBe("1h 20m");
  expect(hackatimeSummaryText([person("a", { ...linked, totalSeconds: 3_600 }), person("b", emptyHackatimeReport())])).toBe("1h (1 of 2 people without data)");
  expect(hackatimeSummaryText([person("a", emptyHackatimeReport()), person("b", emptyHackatimeReport())])).toBe("Not connected");
  expect(hackatimeSummaryText([])).toBe("Not connected");
});

const timed: HackatimeReport = {
  ...linked,
  projectNames: ["build", "docs", "idle"],
  totalSeconds: 14_400,
  days: [
    { day: "2026-12-01", seconds: 3_600, flags: [] },
    { day: "2026-12-04", seconds: 10_800, flags: [{ kind: "suspicious", seconds: 10_800 }] },
  ],
  projects: [
    { name: "build", seconds: 10_800, firstDay: "2026-12-01", lastDay: "2026-12-04" },
    { name: "docs", seconds: 3_600, firstDay: "2026-12-04", lastDay: "2026-12-04" },
  ],
};
// The text a reader sees, without the markup.
const words = (report: HackatimeReport, sessions?: SessionsState) =>
  renderToStaticMarkup(createElement(HackatimePanel, { report, sessions })).replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("shows the totals, days coded, longest day and a share per project from the same rows", () => {
  const text = words(timed);
  expect(text).toContain("Coded on this project 4h First coded Dec 1, 2026, last Dec 4, 2026");
  expect(text).toContain("Days coded 2 2h on an average coding day");
  expect(text).toContain("Longest day 3h Dec 4, 2026, flagged");
  expect(text).toContain("build 3h 75%");
  expect(text).toContain("docs 1h 25%");
  expect(text).toContain("No time stored here: idle");
  expect(text).toContain("2026-12-04 3h High day compared with recent activity");
});

test("coding sessions say when they are not known instead of showing a zero", () => {
  expect(words(timed)).not.toContain("Coding sessions");
  expect(words(timed, { status: "loading" })).toContain("Coding sessions ...");
  expect(words(timed, { status: "none", reason: "Hackatime could not be read." })).toContain("Coding sessions Not read Hackatime could not be read.");
  const ready = words(timed, { status: "ready", counts: { total: 7, longestSeconds: 5_400, byProject: { build: 6, docs: 1 } } });
  expect(ready).toContain("Coding sessions 7 Longest 1h 30m");
  expect(ready).toContain("6 coding sessions first coded");
  expect(ready).toContain("1 coding session first coded");
});

test("a person without data gets no chart and no totals", () => {
  const text = words(linked);
  expect(text).not.toContain("Longest day");
  expect(text).not.toContain("Day by day");
  expect(text).toContain("No time recorded");
});

test("the breakdown lists only groups with data and names their scope", () => {
  const rows = [{ name: "Rust", seconds: 300, percent: 75 }, { name: "CSS", seconds: 100, percent: 25 }];
  const data = { projectLanguages: rows, languages: [], editors: rows, operatingSystems: [], machines: [] };
  expect(breakdownGroups(data).map((group) => group.label)).toEqual(["Languages here", "Editors"]);
  const html = renderToStaticMarkup(createElement(HackatimeBreakdown, { data }));
  expect(html).toContain("This project");
  expect(html).toContain("75.0%");
  expect(html).toContain('aria-pressed="true"');
});

test("a sample ship's days come from its journal and add up to its Hackatime time", () => {
  const report = sampleHackatimeReport(
    [{ name: "a", minutes: 60, sessions: 2 }, { name: "b", minutes: 30, sessions: 1 }],
    { NODE_ENV: "development" } as NodeJS.ProcessEnv,
    { journalDays: [{ day: "2026-11-02", minutes: 200 }, { day: "2026-11-01", minutes: 100 }], languages: [{ name: "Rust", percent: 100 }], trust: "green" },
  );
  expect(report.days.map((row) => [row.day, row.seconds])).toEqual([["2026-11-01", 1_800], ["2026-11-02", 3_600]]);
  expect(report.sampleDetail?.sessions).toEqual({ total: 3, longestSeconds: 0, byProject: { a: 2, b: 1 } });
  expect(report.sample).toBe(true);
});
