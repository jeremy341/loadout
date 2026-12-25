import { describe, expect, test } from "bun:test";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { FirstPassCard } from "../app/_components/FirstPassCard";
import type { JournalRow } from "./db";
import { computeClaimedHours } from "./hours";

const entry = (id: number, title: string, hours: number, kept: number | null, over: Partial<JournalRow> = {}): JournalRow => ({
  id, project_id: 100031, user_id: "cm9builder", title, content: "", hours, approved_hours: kept, deflation_reason: kept !== null && kept < hours ? "No commits for this stretch" : null, created_at: "2026-12-01T10:00:00Z", edited_at: null, ...over,
});
const journals = [entry(1, "Solder the board", 4, 2.75), entry(2, "Write the firmware", 2.5, null), entry(3, "Last ship's case", 3, 1, { earlier_ship: true })];
const logged = computeClaimedHours({ hackatimeSeconds: 0, journals: journals.slice(0, 2), raw: true, exact: true });
const card = (over: Partial<ComponentProps<typeof FirstPassCard>> = {}) =>
  renderToStaticMarkup(<FirstPassCard verdict="approved" by="Ines Caetano (cm9reviewer)" at="2026-12-20T09:00:00Z" credited={5} logged={logged} journals={journals} totalReason="Rounded down for the unused enclosure" note="Looks solid." isOwner={false} isOwn={false} {...over} />);
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "");

describe("what the final reviewer sees of the first pass", () => {
  test("hours logged and credited, the total cut, and each cut entry with its reason", () => {
    const html = text(card());
    expect(logged).toBe(6.5);
    expect(html).toContain("recommended 5h of 6h 30m logged");
    expect(html).toContain("Cut 1h 30m (-23%)");
    expect(html).toContain("Solder the board: 4h to 2h 45m. No commits for this stretch");
    expect(html).toContain("Rounded down for the unused enclosure");
    expect(html).not.toContain("Write the firmware");
    expect(html).not.toContain("Last ship&#x27;s case");
  });

  test("someone on the ship sees the hours, not the reviewer's words", () => {
    const html = text(card({ isOwn: true }));
    expect(html).toContain("Solder the board: 4h to 2h 45m");
    for (const words of ["No commits for this stretch", "Rounded down", "Looks solid."]) expect(html).not.toContain(words);
  });
});
