# Public homepage: fit pass after the LOADOUT feel work

**Status:** 12 Dec 2026, working brief for one pass on `design/homepage-loadout-fit`. Not reviewed by the owner. A record once built; the [design system](../../docs/design/system/design-system.md) stays the authority.

**Surface:** the public homepage at `/` only: `app/page.tsx`, `app/_components/home/` (`SiteNav`, `Hero`, `Toolbelt`, `Eras`), `app/home.css`, `app/prize-belt.css`. Not the signed-in dashboard, not the Docs, not the 404 beyond the shared nav. The mole, its timer lifecycle ([`mole-timer-lifecycle.md`](mole-timer-lifecycle.md)) and its look are untouched.

**Binds to:** [`DESIGN.md`](DESIGN.md), the design system, [`homepage-copy-record.md`](homepage-copy-record.md) and [`homepage-layout-motion-record.md`](homepage-layout-motion-record.md). No new tokens, colours, fonts, sprites, dependencies or schema. No new fact, number, date or eligibility wording; the only added visible words are "Working numbers.", copied from the existing FAQ answer for the same values.

## Design read

Reading this as: a recruiting page for a proposed program, read by teenagers deciding whether to care, and by the parents and teachers who check whether it is real. The field-manual identity (pixel signage, depth markers, ink rules, one accent) stays: the design system keeps public surfaces on their own rules, and moving the homepage onto Field Zine paper sheets is an owner decision (critique finding 13). This pass carries over the parts of the new UI that are rules rather than looks: one filled button per screen, a 12px floor for labels, 44px primary targets, draft values labelled, decoration that steps aside in forced colours.

Dials: variance unchanged (the existing composition), motion 1 (one colour fade on the nav button, none under reduced motion), density unchanged.

Critique with evidence: `internal/reports/codebase-audit-2026-12-10/homepage-critique.md`. Before shots: `R/ui-shots/homepage/before`.

## Changes

| # | Part | Change | Reused |
| --- | --- | --- | --- |
| 1 | Nav RSVP (`SiteNav`, `home.css`) | While the page's hero primary button is on screen, the nav RSVP shows as the quiet paper button (paper ground, ink text, the same 2px ink border and 1px block shadow); once the hero button has left the screen it is the filled plate again. Same link, label and position. On the 404 and cave-in pages the hero has its own primary, so the same rule applies there. | `.btn`, `--pl1`/`--surface`, `--fg`, IntersectionObserver |
| 2 | Nav RSVP and theme chooser height | 44px tall at every width (was 30px above 700px). The two stay equal, as the accessibility spec requires; the 58px bar does not grow. | existing rules |
| 3 | Hero status line (`.hero-facts`) | 14px from 701px, 13px on phones and 12px at 370px and below, where it must stay one row clear of the Docs tab (was 12px and 10px). Same face, words, order and scramble. | DotGothic16 as now |
| 4 | Label floor | Every homepage label is at least 12px: How it works step labels and Era card labels (10px), Era step numbers, track tags, the Research chip, the prize kind and "Limited" (11px). Nav links stay 11px (documented; owner decision). | existing faces |
| 5 | Era cards | Descriptions at the page's card description size (16px, 1.6, balanced lines), titles as `h3` with the same `.cn` look. | `.dsc`, `semantics.css` margin reset |
| 6 | Toolbelt | "Working numbers." under the two reward rows, in the section's `.note` style, so the values carry the same label the FAQ gives them. | `.note` |
| 7 | Forced colours | The ASCII drawings are hidden under `forced-colors: active`, as the grain already is. | — |
| 8 | Hero with the join link off | The secondary "EXPLORE TRACKS" is rendered only when RSVP is on, so that configuration has one hero button instead of two with the same target. | `RSVP_ENABLED` |
| 9 | Design system | The stale depth-navigation rail and ruler lines are corrected to the current code (removed in #80). Documentation only. | — |
| 10 | How it works step header on phones (found while checking #4) | Up to 700px the step label and icon sit on the first row and the title on the second; the icon used to span both rows and covered long titles. | existing grid |

Not changed: copy (apart from #6), section order, depth markers, the hero composition and its markings, the badge and the two fixed tabs (shared with the Docs; owner decision), the prize belt, FAQ wording, the organiser section, the footer, the mole.

## States

- Nav RSVP: page top (quiet, hero button visible), scrolled past the hero (filled), scrolled back up to the hero (quiet), deep link to `#faq` on load (filled once the observer runs), mobile menu open (unchanged), join link off (label "EXPLORE TRACKS", same rule), no JavaScript (server render is quiet on the homepage, the hero button is the filled one in view).
- Hero: RSVP on (two buttons), RSVP off (one button).
- Themes: dark and light; colour-vision palettes and stronger contrast inherit through the same tokens.

## Interaction and motion

- The nav button's background and text colour fade over 160ms with the house easing (`--ease`) only when motion is allowed (`prefers-reduced-motion: no-preference` and the motion preference not paused); otherwise the swap is instant. Hover and press keep the existing block-shadow feedback.
- Nothing else moves differently. The hero entrance, reveals and scrambles are untouched.

## Responsive and accessibility

- 1440, 390 and 320 in both themes: no sideways scroll; the hero status line wraps under the buttons if needed; the nav stays one row at 320 to 430 at default text settings (existing spec).
- The nav button keeps its accessible name, focus outline and 44px height in both states; the quiet state is ink on paper (above 4.5:1 in both themes). Colour is not the only difference: the filled state changes ground, the label never changes.
- Forced colours: the button uses system colours as before; ASCII hidden; nothing else changes.
- Reduced motion, Pause motion, Hide background grid and the decoration choices behave as before.
- Heading outline gains two `h3` under Community Eras.

## Acceptance

1. First screen at 1440 and 390 has one filled button (the hero RSVP) in both themes; after scrolling past the hero and back up, the nav RSVP is filled and then quiet again.
2. No homepage text below 12px apart from the nav links; hero status line 14px desktop, 13px phones, 12px at 370px and below.
3. Toolbelt shows "Working numbers."; the numbers and their wording are unchanged.
4. Forced-colours first screen has no ASCII drawing over the frame corners.
5. With `NEXT_PUBLIC_LOADOUT_JOIN_URL` empty the hero has one button.
6. After screenshots at the same sizes and themes in `R/ui-shots/homepage/after` with a horizontal-scroll report.
7. `bun run typecheck`, ESLint on changed files, `bun run design-debt` (no rise), the homepage unit tests, `e2e/homepage.spec.ts` and the homepage parts of `e2e/accessibility.spec.ts` with axe pass.

## Pre-flight

Identity lock: existing tokens, faces and sprites only. Anti-slop: no new cards, gradients, glows or eyebrows; one filled button. Copy: one added label, copied. Self-critique (1 to 4): hierarchy 4, distinctiveness 3 (identity kept as is), consistency 3, accessibility 4, density 3, states 4, copy 4, buildability 4: 29 of 32.

## Skills

frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations, svg-design, pixel-art-sprites and pixel-art-animator were loaded. The motion skill set the nav fade (short, ease-out, off under reduced motion). The SVG, sprite and animator skills gave no work: no SVG, sprite or frame change.

## Build handoff

Built in this branch by the same pass, one commit per change, exactly as above. Owner decisions left open are listed in the critique, section (b).
