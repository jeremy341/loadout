import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HackatimePanel } from "../app/_components/HackatimePanel";
import { emptyHackatimeReport, hackatimeSummaryText, hackatimeTimeText, type HackatimeReport } from "./hackatimeEvidence";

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
