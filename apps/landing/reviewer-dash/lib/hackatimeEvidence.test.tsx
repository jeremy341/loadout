import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { formatDateTime } from "@/reviewer-dash/app/_ui/ui";
import { HackatimePanel } from "../app/_components/HackatimePanel";
import type { HackatimeReport } from "./hackatimeEvidence";

const evidenceModule = await import("./hackatimeEvidence").catch(() => null);
const lapseModule = await import("../app/_components/LapsePanel").catch(() => null);

function renderHackatime(report: HackatimeReport): string {
  return renderToStaticMarkup(createElement(HackatimePanel, { report }));
}

test("maps stored Hackatime rows to project-day totals and rule flags rendered for reviewers", () => {
  expect(evidenceModule).not.toBeNull();
  if (!evidenceModule) return;
  const report = evidenceModule.buildHackatimeReport({
    personId: "person-1",
    projectId: "project-1",
    link: { lastSyncAt: new Date("2026-12-08T10:30:00.000Z"), lastStatus: "ok", lastError: null },
    mappings: [{ personId: "person-1", name: "Loadout build", projectId: "project-1" }],
    hours: [
      { personId: "person-1", hackatimeName: "Loadout build", day: new Date("2026-12-06T00:00:00.000Z"), seconds: 3_600 },
      { personId: "person-1", hackatimeName: "Loadout build", day: new Date("2026-12-07T00:00:00.000Z"), seconds: 3_600 },
      { personId: "person-1", hackatimeName: "Loadout build", day: new Date("2026-12-08T00:00:00.000Z"), seconds: 43_200 },
    ],
    window: { from: new Date("2026-12-01T00:00:00.000Z"), to: new Date("2026-12-08T00:00:00.000Z") },
  });
  const html = renderHackatime(report);
  expect(report.totalSeconds).toBe(50_400);
  expect(html).toContain("Loadout build");
  expect(html).toContain("2026-12-08");
  expect(html).toContain("43200 sec");
  expect(html).toContain("High day compared with recent activity");
  expect(html).toContain(formatDateTime("2026-12-08T10:30:00.000Z"));
});

test("shows no Hackatime data when no linked project rows exist and prints no total", () => {
  expect(evidenceModule).not.toBeNull();
  if (!evidenceModule) return;
  const report = evidenceModule.buildHackatimeReport({
    personId: "person-1",
    projectId: "project-1",
    link: null,
    mappings: [],
    hours: [],
    window: { from: new Date("2026-12-01T00:00:00.000Z"), to: new Date("2026-12-08T00:00:00.000Z") },
  });
  const html = renderHackatime(report);
  expect(html).toContain("No Hackatime data");
  expect(html).not.toContain("0h");
  expect(html).not.toContain("0 sec");
});

test("shows no numeric total for a linked account without rows in the project window", () => {
  expect(evidenceModule).not.toBeNull();
  if (!evidenceModule) return;
  const report = evidenceModule.buildHackatimeReport({
    personId: "person-1",
    projectId: "project-1",
    link: { lastSyncAt: new Date("2026-12-08T10:30:00.000Z"), lastStatus: "ok", lastError: null },
    mappings: [{ personId: "person-1", name: "Loadout build", projectId: "project-1" }],
    hours: [],
    window: { from: new Date("2026-12-01T00:00:00.000Z"), to: new Date("2026-12-08T00:00:00.000Z") },
  });
  const html = renderHackatime(report);
  expect(report.linked).toBe(true);
  expect(report.totalSeconds).toBeNull();
  expect(html).toContain("No Hackatime data");
  expect(html).toContain("Loadout build");
  expect(html).not.toContain("0h");
  expect(html).not.toContain("0 sec");
});
test("account summaries identify their rolling window and do not require a project mapping", () => {
  expect(evidenceModule).not.toBeNull();
  if (!evidenceModule) return;
  const report = evidenceModule.buildHackatimeReport({
    personId: "person-1",
    projectId: null,
    link: { lastSyncAt: null, lastStatus: "ok", lastError: null },
    mappings: [{ personId: "person-1", name: "Unassigned project", projectId: null }],
    hours: [
      { personId: "person-1", hackatimeName: "Unassigned project", day: new Date("2026-12-08T00:00:00.000Z"), seconds: 1_800 },
    ],
    window: { from: new Date("2026-09-01T00:00:00.000Z"), to: new Date("2026-12-08T00:00:00.000Z") },
  });
  const html = renderHackatime(report);
  expect(report.scope).toBe("account");
  expect(html).toContain("Seconds by day in the last 120 days");
  expect(html).toContain("1800 sec");
});
test("labels sample totals as sample data instead of a linked Hackatime account", () => {
  expect(evidenceModule).not.toBeNull();
  if (!evidenceModule) return;
  const report = evidenceModule.sampleHackatimeReport([{ name: "Fixture project", minutes: 37 }], { NODE_ENV: "development" } as NodeJS.ProcessEnv);
  const html = renderHackatime(report);
  expect(html).toContain("Sample data");
  expect(html).not.toContain(">Linked<");
  expect(html).toContain("Daily rows are not available for this sample evidence.");
});
test("labels overlap and capped days using the shared Hackatime rules", () => {
  expect(evidenceModule).not.toBeNull();
  if (!evidenceModule) return;
  const report = evidenceModule.buildHackatimeReport({
    personId: "person-1",
    projectId: "project-1",
    link: { lastSyncAt: null, lastStatus: "ok", lastError: null },
    mappings: [
      { personId: "person-1", name: "A mapped project", projectId: "project-1" },
      { personId: "person-1", name: "B mapped project", projectId: "project-1" },
      { personId: "person-1", name: "Other project", projectId: "project-2" },
    ],
    hours: [
      { personId: "person-1", hackatimeName: "A mapped project", day: new Date("2026-12-06T00:00:00.000Z"), seconds: 3_600 },
      { personId: "person-1", hackatimeName: "B mapped project", day: new Date("2026-12-06T00:00:00.000Z"), seconds: 1_800 },
      { personId: "person-1", hackatimeName: "A mapped project", day: new Date("2026-12-07T00:00:00.000Z"), seconds: 40_000 },
      { personId: "person-1", hackatimeName: "Other project", day: new Date("2026-12-07T00:00:00.000Z"), seconds: 20_000 },
    ],
    window: { from: new Date("2026-12-01T00:00:00.000Z"), to: new Date("2026-12-08T00:00:00.000Z") },
  });
  expect(report.days[0]?.flags.map((flag) => flag.kind)).toContain("overlap");
  expect(report.days[1]?.flags.map((flag) => flag.kind)).toContain("capped");
  const html = renderHackatime(report);
  expect(html).toContain("Overlapping Hackatime projects mapped here");
  expect(html).toContain("Daily time cap applied");
});

test("renders stored Lapse URLs as plain external links without embedding", () => {
  expect(lapseModule).not.toBeNull();
  if (!lapseModule || !evidenceModule) return;
  const lapses = evidenceModule.buildLapseEvidence([
    { id: "journal-1", title: "First build session", createdAt: new Date("2026-12-01T10:00:00.000Z"), lapseUrl: "https://lapse.example/watch/first" },
  ]);
  const html = renderToStaticMarkup(createElement(lapseModule.LapsePanel, { lapses }));
  expect(html).toContain('href="https://lapse.example/watch/first"');
  expect(html).toContain('target="_blank"');
  expect(html).toContain('rel="noopener noreferrer"');
  expect(html).not.toContain("<iframe");
});

test("renders automatic Hackatime Lapse recordings with playback and thumbnail", () => {
  expect(lapseModule).not.toBeNull();
  if (!lapseModule || !evidenceModule) return;
  const lapses = evidenceModule.buildLapseEvidence([], [
    {
      id: "auto-1",
      name: "Board bring-up",
      duration: 94,
      playbackUrl: "https://media.example.test/board.mp4",
      thumbnailUrl: "https://media.example.test/board.jpg",
    },
  ]);
  const html = renderToStaticMarkup(createElement(lapseModule.LapsePanel, { lapses }));
  expect(html).toContain("Hackatime recording");
  expect(html).toContain("Board bring-up");
  expect(html).toContain("94 seconds");
  expect(html).toContain('src="https://media.example.test/board.mp4"');
  expect(html).toContain('poster="https://media.example.test/board.jpg"');
  expect(html).toContain("preload=\"none\"");
  expect(html).not.toContain("<iframe");
});

test("shows a plain empty state for projects with no Lapse links", () => {
  expect(lapseModule).not.toBeNull();
  if (!lapseModule || !evidenceModule) return;
  const lapses = evidenceModule.buildLapseEvidence([
    { id: "journal-1", title: null, createdAt: new Date("2026-12-01T10:00:00.000Z"), lapseUrl: null },
  ]);
  const html = renderToStaticMarkup(createElement(lapseModule.LapsePanel, { lapses }));
  expect(html).toContain("No Lapse recordings");
  expect(html).not.toContain("<video");
  expect(html).not.toContain("<iframe");
});
