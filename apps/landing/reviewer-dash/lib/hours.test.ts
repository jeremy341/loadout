import { describe, expect, test } from "bun:test";

import { computeClaimedHours, timeSplit } from "./hours";
import { JOURNALS, PROJECTS } from "./sample/index";

const minutes = (rows: { hours: number }[]) => rows.reduce((sum, row) => sum + Math.round(row.hours * 60), 0);
const journalSum = (rows: { hours: number | string }[]) => rows.reduce((sum, row) => sum + Number(row.hours), 0);

describe("the time split on the Overview tab", () => {
  test("Hackatime the total does not count stays out of the rows", () => {
    const split = timeSplit({ loggedHours: 6.75, journalHours: 6.75, hardware: false, hackatimeHours: 2 });
    expect(split.counted).toEqual([{ key: "journals", label: "Journals", hours: 6.75 }]);
    expect(split.evidence).toEqual({ hours: 2 });
  });

  test("Hackatime that is the counted time is one row, not repeated", () => {
    const split = timeSplit({ loggedHours: 15, journalHours: 5, hardware: false, hackatimeHours: 10 });
    expect(split.counted.map((row) => [row.label, row.hours])).toEqual([["Hackatime", 10], ["Journals", 5]]);
    expect(split.evidence).toBeNull();
  });

  test("Hackatime that differs from the counted time is also shown apart", () => {
    const split = timeSplit({ loggedHours: 15, journalHours: 5, hardware: false, hackatimeHours: 12 });
    expect(minutes(split.counted)).toBe(15 * 60);
    expect(split.evidence).toEqual({ hours: 12 });
  });

  test("tracked hardware time gets its own Lapse row", () => {
    const split = timeSplit({ loggedHours: 49, journalHours: 24, hardware: true, hackatimeHours: null });
    expect(split.counted.map((row) => [row.label, row.hours])).toEqual([["Lapse", 25], ["Journals", 24]]);
    expect(split.evidence).toEqual({ hours: null });
  });

  test("rows add up to the minute when the parts would round apart", () => {
    const split = timeSplit({ loggedHours: 2 / 3 + 20.5 / 60, journalHours: 20.5 / 60, hardware: false, hackatimeHours: null });
    expect(minutes(split.counted)).toBe(Math.round((2 / 3 + 20.5 / 60) * 60));
  });

  test("every sample ship adds up to its logged total", () => {
    for (const project of PROJECTS) {
      const journals = JOURNALS.filter((entry) => entry.project_id === project.id);
      const loggedHours = computeClaimedHours({ hackatimeSeconds: project.hackatime_seconds, kind: project.kind, ownerUserId: project.user_id, journals, raw: true, exact: true });
      const split = timeSplit({ loggedHours, journalHours: journalSum(journals), hardware: project.kind === "hardware", hackatimeHours: null });
      expect(minutes(split.counted)).toBe(Math.round(loggedHours * 60));
    }
  });
});
