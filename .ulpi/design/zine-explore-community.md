# Explore, Community and Review Queue: zine page structure

Date: 3 December 2026. Binds to `DESIGN.md`, `boxed-paper-ui.md` and the current design system. Follows `workbench-community-pass.md` for flows and states, which do not change.

**Design read.** A builder-facing zine: figures first, then the words that explain them, then the actions. Product UI, quiet motion (none added), denser than a landing page. Type, paper, sprites and tables come from the shared platform styles (`pf-z-*`, `pf-paper`). No new fonts, colours, art, routes, data or copy.

**Signature.** Big rust figures on hand-cut sheets, with square numbered steps for anything that is a real sequence.

## Structure per page

| Page | Structure |
| --- | --- |
| Explore | Search and track filters share one sheet. Cards use the shared notebook cover (`CoverArt`) with the track label top left, so its initial stays clear. Card footer is two rows: builder on the first, status, entries and time on the second. Titles take up to two lines. |
| Ideas board and detail | The score is the big figure. Detail uses the width: text and applications beside a votes sheet. |
| Community hub | The Era is a set of sheets: name, three stat sheets (points, days, status), then previous, current and next as steps numbered by their real stage. Section cards carry a pixel sprite. |
| Show & Tell and session | Upcoming sheet, then past sessions as separate sheets with the session number in a step badge. Session facts are stat sheets. |
| Community ideas and detail | Vote count as the big figure; sheets sit two across when there is room. |
| Leaderboard | Zine zebra table, numbers right-aligned. The sheet is a named, focusable region for the case where very large text on a small phone makes it scroll sideways. |
| Goals | Each goal leads with its percentage. |
| News | Date column beside each note. |
| Events | Counts as stat sheets. One sheet per event, date as the large figure on the right. |
| Review Queue | Search first. Total and last-day verdicts as stats, stages as a zebra table. Visitors get the same sheets as builders. |

Tick lists are not used: none of these pages has copy that states a met or unmet checklist.

## States and behaviour

Loading, empty, error, disabled, filtered and offline states keep their words and actions. Sample labels stay. Counts and figures only come from data the page already loads. One filled button per screen: when several events are open, only the first one not yet joined is filled.

## Responsive

Grids use `auto-fit` or `auto-fill` with a `min()` floor, so no new breakpoints. 320, 390 and 1440 px and doubled reading size have no page-level horizontal scroll. Builder names are never cut off.

## Accessibility (acceptance)

- Heading levels, accessible names, list and table semantics, progressbars and `data-testid` values are unchanged. The hub has one `h2` and no `h3`.
- Sprites are decorative (`alt=""`). Step badges keep a spoken "Session" or stage word.
- Headings set in the pixel face on these pages turn ligatures off, because "fi" reads as a capital F.
- Class hooks used by browser tests stay: `cm-hero`, `cm-hero-name`, `cm-card-title`, `cm-staging`, `cm-banner`, `cm-idea`, `cm-news`, `cm-goals`, `cm-goal-value`, `cm-leader`, `cm-rank`, `cm-note`, `cm-event*`, `cm-kicker`, `cm-count`, `cm-showcases`, `pf-explore-*`, `pf-id-*`, `pf-rq-pipeline`.
- Axe passes in dark and light; focus stays visible; forced colours keep bars and badges readable.

Implementation handoff: theme the existing shared primitives; do not redesign or restyle them.
