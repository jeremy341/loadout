# Review Queue paper pipeline

Status: scoped implementation brief, 3 December 2026. Binds to DESIGN.md, docs/design/system/ui-theme.md and shared-paper-controls.md; no shared component, token or shell changes.

## Design read

A Field Zine status board for builders checking their own submission: a compact lookup sheet, two first-review paper slips feeding one final-check sheet, and a separate daily activity strip. Preserve the existing graphite/cream stock, Pixelify headings, Jersey figures and mono reading face. Retire the undifferentiated filled bar and small table. No new palette, fonts, dependencies, artwork, gradients or ambient motion. The signature is the parallel software/hardware lanes joining final checks, not three generic metric cards. Impact 4, fit 5, feasibility 5, performance 5, consistency risk 1. Dials: variance 4, motion 1, density 5.

## Scope and interaction

Only apps/landing/app/review-queue and this brief. The signed-in platform shell and visitor plain frame keep their existing navigation, Accessibility control, theme controls and title. Search stays above the pipeline. Keep the endpoint, two-minute refresh, abort cleanup, previous-position memory, initial q URL parameter, share links, slash-to-focus and Escape-to-clear. No lists of projects or new identifying data. All counts, positions, wait times and daily verdicts come from the existing snapshot.

## Components and states

- Search: existing labelled Input, prominent pixel heading, visible keyboard cue, existing hint and a plain statement that both queues are searched. Shared Button for copy and retry; no new filter controls.
- Result: inset queue ticket with the existing exact position sentence, prominent position, status, wait/ahead counts and movement. Keep the native labelled progress element. Copy success/failure becomes visible as well as announced. Multiple matches invite exact #ID; no match suggests refining the query. Final checks preserves its existing status sentence.
- Loading: retain the whole pipeline shape, use unavailable markers rather than invented zeroes, announce loading once. A populated query shows an explicit waiting state. Initial failure shows the existing error plus a reload action; stale data stays visible with the existing warning and is not labelled live.
- Pipeline: total and update time in a compact summary; two parallel first-review lanes and a final-check sheet connected spatially, with words carrying the sequence. Counts stay labelled even when zero. Daily activity separates total verdicts, approved and returned-for-changes counts. Counts-only note stays intact.

## Responsive and accessibility

One-column source order at small widths; switch only at existing 700px breakpoint. Intrinsic wrapping for the activity strip and search; min-width zero throughout. At 320px and 200% text, no page overflow or clipped result. Preserve headings Review Queue, Find your project and Review pipeline, their IDs, searchbox name, progress name and every existing href. No data-testids exist to rename. Table caption Projects in review by stage becomes the accessible name of the stage group. Add stage and daily-activity headings; no existing heading removed. Shared focus ring and control sizes remain 44px minimum / 52px in larger-controls mode. No new animation. Forced colours keep borders and words, not colour-dependent meaning. Token contrast follows the theme contract: body at least 4.5:1, large figures at least 3:1.

## Verification and preflight

Use only the existing localhost:3001 server. Read-only browser checks for both roles, dark/light, 1440/390/320, 200% reading size, keyboard focus, URL query, matching/multiple/final/no-result, loading, unavailable and stale snapshots. Use real local data for main captures; synthetic snapshots only in isolated browser checks, never persisted. Axe on both roles/themes and scoped state checks. Run typecheck, lint, unit tests and design-debt; no production build or e2e specs. Report unrelated failures without editing them.

Design gate: locked identity and actual data only; search, flow and activity use distinct layouts; no generic equal-card grid, nested raised cards, glass, extra ornaments or decorative movement. Preflight design scores: distinction 3, hierarchy 4, consistency 4, accessibility 3, state coverage 4, copy 3, restraint 4, motion 4. Browser evidence is required before acceptance. Implementation stays with the current assigned engineer; no further delegation.

## Verified results

Read-only browser verification passed 16 role/theme/viewport layouts and 51 interaction checks, with zero horizontal overflow, broken count/stage labels, automated accessibility violations or page errors. The matrix covered builder/visitor, dark/light, 1440/390/320px, and 320px at 200% reading size. Search inputs measured 52px high normally and 62.8px at 200%; keyboard focus was 2px. Enlarged copy controls met 52px minimum dimensions. Screenshots confirmed desktop lane hierarchy, readable narrow layouts, aligned daily figures and visible result/error feedback.

URL lookup, slash/Escape, exact/multiple/final/no-match results, copy success/failure, two-minute refresh and prior-visit movement, stale data, initial failure, query-preserving retry, loading and forced-colour borders passed. Browser fixtures were isolated; no server data was changed. Typecheck and lint passed, with seven unrelated existing lint warnings. Unit tests reported 2,949 passed, 21 skipped and zero failed. Scoped whitespace checks passed.

The repository design-debt check remains blocked by ambient-motion counts outside this scope (5 against baseline 4); the queue adds none. No production build or existing browser specs were run, as required. Browser verification used Chromium and automated accessibility checks, not a manual screen-reader or cross-browser audit. Captures and the machine-readable report remain outside the repository.

Semantic changes: the former table caption names a stage group instead; new headings are Software, first review; Hardware, first review; Final checks; and Last 24 hours. The retry button adds the accessible name Try again. Existing headings, accessible control names, IDs and hrefs remain unchanged; no test IDs were changed.
