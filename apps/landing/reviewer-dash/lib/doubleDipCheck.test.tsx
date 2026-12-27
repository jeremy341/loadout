import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { DipCheckPanel } from "@/reviewer-dash/app/_components/DipCheckPanel";
import { toDipCheck } from "./doubleDipCheck";

const row = (status: string, detail: object) =>
  ({ id: "c1", projectId: "p1", kind: "double-dip", status, score: null, summary: "Summary.", detail, checkedAt: new Date("2026-12-01T10:00:00Z") }) as never;

describe("toDipCheck", () => {
  test("reads matches and turns their seconds into dates", () => {
    const check = toDipCheck(row("flagged", { systemNote: "SYSTEM: x", skipped: [], matches: [{ url: "https://a.test", program: "Other", hours: 4, approvedAt: 1_750_000_000, title: null }] }), false);
    expect(check.matches).toEqual([{ url: "https://a.test", program: "Other", hours: 4, builderHours: 0, approvedAt: "2025-06-15T15:06:40.000Z", title: null }]);
  });

  test("a row with no detail has no matches and nothing skipped", () => {
    expect(toDipCheck(row("cleared", null as never), false)).toMatchObject({ matches: [], skipped: [], systemNote: "" });
  });
});

describe("DipCheckPanel", () => {
  test("a skipped archive is never shown as a clean result", () => {
    const html = renderToStaticMarkup(<DipCheckPanel check={toDipCheck(row("cleared", { skipped: ["YSWS archive not connected"] }), false)} repoUrl="https://github.com/a/b" demoUrl={null} />);
    expect(html).toContain("Not compared: YSWS archive not connected");
    expect(html).toContain("Check by hand:");
  });

  test("says when nothing was saved", () => {
    expect(renderToStaticMarkup(<DipCheckPanel check={null} repoUrl={null} demoUrl={null} />)).toContain("No double-dip check is saved");
  });
});
