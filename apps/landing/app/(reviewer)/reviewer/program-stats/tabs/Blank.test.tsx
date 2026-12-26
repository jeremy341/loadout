// The Program stats empty state and the sections it leaves out.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { statRange } from "@/lib/platform/program-stats";
import { Grid, Missing, NoData, rangeHref, widerDays, type Section } from "./Blank";

const CLOCK = new Date("2026-12-26T12:00:00.000Z");

describe("program stats without data", () => {
  test("offers only the windows that could hold something, keeping the tab", () => {
    expect(widerDays(statRange({ days: "7" }, CLOCK))).toEqual([30, 90]);
    expect(widerDays(statRange({ days: "30" }, CLOCK))).toEqual([90]);
    expect(widerDays(statRange({ days: "90" }, CLOCK))).toEqual([]);
    const custom = statRange({ from: "2026-12-01", to: "2026-12-09" }, CLOCK);
    expect(widerDays(custom)).toEqual([30, 90]);
    expect(rangeHref(custom, "shop")).toBe("/program-stats?from=2026-12-01&to=2026-12-09&tab=shop");
    expect(rangeHref(statRange({ days: "30" }, CLOCK), "overview")).toBe("/program-stats?days=30");
  });

  test("names the range and says when a group is too small", () => {
    const range = statRange({ days: "7" }, CLOCK);
    const none = renderToStaticMarkup(<NoData range={range} tab="hours" line="A short line." />);
    expect(none).toContain("Nothing to show for the last 7 days");
    expect(none).toContain('href="/program-stats?days=30&amp;tab=hours"');
    expect(renderToStaticMarkup(<NoData range={range} tab="hours" line="A short line." withheld />)).toContain("Too few builders");
  });

  test("leaves empty sections out of the grid and names them once", () => {
    const sections: Section[] = [
      { name: "Orders", empty: false, card: <p>drawn</p> },
      { name: "Ore", empty: true, card: <p>blank</p> },
      { name: "Region", empty: true, withheld: true, card: null },
    ];
    const grid = renderToStaticMarkup(<Grid className="ps-two" sections={sections} />);
    expect(grid).toBe('<div class="ps-two"><p>drawn</p></div>');
    const missing = renderToStaticMarkup(<Missing sections={sections} />);
    expect(missing).toContain("Nothing to show yet: Ore.");
    expect(missing).toContain("not shown: Region.");
    expect(renderToStaticMarkup(<Grid className="ps-two" title="Now" sections={sections.slice(1)} />)).toBe("");
  });
});
