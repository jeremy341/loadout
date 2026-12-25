# Hackatime tab: stats and charts

**Status:** Scoped implementation brief, 26 Dec 2026.
**Binds to:** `DESIGN.md`, [`reviewer-evidence-real-data.md`](reviewer-evidence-real-data.md), [`hackatime-lapse-evidence.md`](hackatime-lapse-evidence.md) and `docs/design/system/design-system.md`.
**Surfaces:** the Hackatime tab of `/reviewer/review/[id]`, and the same panel on `/reviewer/projects/[id]` and `/reviewer/players/[id]`.
**Source:** Pixl's `HackatimePanel`, `FileTimeCard` and trust card (`references/pixl/apps/internal-dashboard`, MIT).

## What was missing against Pixl

| Pixl shows | Before | Now |
| --- | --- | --- |
| Coded on this project, coding sessions | One total | Four tiles: tracked time, coding sessions, days coded, longest day |
| A bar per linked project with share, sessions, first and last activity | Name, dates and time in a row | The same bar. The share is of the time shown here |
| Donut: languages, editors, operating systems, machines | Five plain lists | One donut with a switch and a readable list |
| Trust factor in words | One fixed sentence | A sentence for each level |
| Time by file with a bar per file and four totals | A sentence and a list | Four totals and a bar per file |
| Lapse length as time | Raw seconds | Hours and minutes |

LOADOUT adds one thing Pixl has not: coded time per day, from the daily rows it already stores, with flagged days drawn apart.

## Data and privacy

- Nothing new is stored, and no table, consent text or environment setting changes.
- Tiles, the daily chart and the project bars read the stored daily rows.
- Coding sessions are counted from the same live spans that already give commits their tracked time, inside the ship's window and at most 120 days back. The builder's consent names them ("daily time spans"). Only counts leave the server, never clock times.
- Languages, editors, operating systems, machines, trust and time by file stay behind `LOADOUT_HACKATIME_REVIEW_DETAIL`, which waits for a consent text that names them. When it is on, they load once the tab is opened; time by file still waits for its button.
- Pixl's "% of all-time" is left out. It would tell reviewers how much a builder codes elsewhere, which the consent does not name.
- Sample ships draw their charts from the sample's own journal days, languages and trust, under the existing sample notice.

## States

No link, no mapping, never synced, failed sync and no time keep their words and show no number and no chart. Sessions read "Not read" with the reason when Hackatime cannot be reached. A failed live read keeps the stored evidence and offers a retry.

## Design and accessibility

- Existing parts only: `StatGrid`, `Stat`, `Badge`, `Details`, `Table`, the Bklit bar and pie charts and the budget page's seven pattern fills (moved to `ChartFills.tsx`). No new colour or font.
- LOADOUT's chart colours are too close for some colour-blind readers, so slices differ by pattern, and flagged days are striped as well as amber. A legend and words carry the same facts.
- Charts are hidden from assistive technology. The lists and the "Day by day" table hold every value.
- One axis per chart. A range over 60 days is drawn by week. Motion stops under reduced motion.
- Long names and paths wrap; no page-level sideways scroll at 390 px.

## Acceptance

- Totals in the tiles, bars and table come from the same rows and agree.
- Slices add up to the total. Rows past six fold into "Other".
- Typecheck, lint, design debt, unit tests, the reviewer browser specs and an axe scan pass.
