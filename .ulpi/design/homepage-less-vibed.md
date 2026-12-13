# Public homepage: a little less "vibed"

**Status:** 12 Dec 2026, working brief for one pass on `design/homepage-loadout-fit`, after [`homepage-loadout-fit.md`](homepage-loadout-fit.md). Revised the same day after the owner's correction: **the homepage effects stay** (grain, every hover light-up, the scrambles, desktop card hover, the reveals, the ASCII drift, the prize belt and the mole). This pass fixes bugs around the effects and never cuts or weakens one. A record once built; the [design system](../../docs/design/system/design-system.md) stays the authority.

**Surface:** the public homepage at `/` only: `app/page.tsx`, `app/layout.tsx` (one inline script), `app/_components/motion-preference.ts`, `app/_components/SmoothScroll.tsx`, `app/_components/home/`, `app/home.css`, `app/motion.css`, `app/depth-dark.css`. Not the participant platform, not the Docs pages. The mole, its look, interaction and timer lifecycle ([`mole-timer-lifecycle.md`](mole-timer-lifecycle.md)) are untouched.

**Binds to:** [`DESIGN.md`](DESIGN.md), the design system, [`homepage-copy-record.md`](homepage-copy-record.md), [`homepage-layout-motion-record.md`](homepage-layout-motion-record.md) and [`public-css-hygiene.md`](public-css-hygiene.md). Existing tokens, faces and sprites only (the Raspberry Pi photo already on the prize belt is reused). No new colour, font, sprite, dependency, schema, fact, number, date or eligibility wording. Draft values stay labelled.

**Sources:** a reviewer said the page reads as generated. Three critiques in `internal/reports/codebase-audit-2026-12-10/`: `homepage-vibed-craft.md` (the revised version, which keeps every effect), `homepage-vibed-visual.md`, `homepage-vibed-copy.md`. The owner asked to improve it "a bit": this pass takes the craft critique's "do these first" bugs first, then the owner-approved copy, one commit each, and leaves the rest.

## Design read

Reading this as: a recruiting page for a proposed program, read by teenagers and by the adults who check whether it is real, in LOADOUT's industrial field-manual language (pixel signage, depth markers, ink rules, one accent). The critics agree the content is specific and the identity is real; what reads as generated is the rough edges around the effects: a headline that blinks, a card stuck mid-hover on a phone, depth numerals nobody can see on touch, layout jumps at in-between widths, reveals that blink, and a stylesheet that overrides itself. The bet is that effects which never misfire read as hand-made: keep every effect and make each one behave.

Dials: variance, motion and density unchanged. No effect is added or removed; only its timing, reach and failure cases change.

## Changes (one commit each)

| # | Source | Change | Reused |
| --- | --- | --- | --- |
| 1 | Craft 1 | **Motion flag before first paint.** An inline `<head>` script sets `data-motion-paused` from the system setting and the stored Reduce motion choice before the page paints; `MotionPreference` no longer writes the server default back during hydration. The hero headline no longer paints, vanishes at about 860ms and drops in again. The entrance itself is unchanged. | `loadout-reduce-motion` key, existing CSS |
| 2 | Craft 4 | **Card hover only where there is hover.** The stray, unscoped lift (it stuck on a touch screen after a tap on a Tracks card) goes; the desktop slide and hard shadow and the press stay exactly as they were, and the two hover shadow rules move inside `(hover: hover)`. An earlier commit in this pass removed the desktop hover as well; it was corrected by a new commit after the owner's 12 Dec correction. | existing rules |
| 3 | Craft 3 | **Depth markers readable on touch screens.** Where the lamp never runs (`(hover: none), (pointer: coarse)`), numeral and label rest at `--mut`, at least 3:1 in both themes. A fine pointer keeps the faint-until-lit marker unchanged. An earlier commit made them readable on every device; corrected the same way as row 2. | `--mut` |
| 4 | Craft 5 | **Toolbelt steps 2 × 2 from 701 to 1024px** instead of four 183px columns that broke "open-/source". | existing grid |
| 5 | Craft 5 | **Hero ASCII clear of the hero text.** From 640 to 1359px the two drawings sit in the hero's empty lower corners, clear of the Docs tab, not behind the headline, copy and buttons. They keep their drift and light-up. Unchanged from 1360px; still hidden under 640px. | existing fields |
| 6 | Craft 6 | **Docs tab animates its slide only**, not `transition: all` (which animated the border width). The 2/4/4/2 border still grows on hover. | — |
| 7 | Craft 8 | **One smooth scroller, one anchor offset.** Lenis stays and smooths in-page anchor jumps; the CSS smooth scrolling under it, the 96px section scroll margin and Lenis's −90px offset go, so every anchor lands at the one `scroll-padding-top` (94px) with or without Lenis, and a deep link opens straight at its section. | `loadout.css` |
| 8 | Craft 11 | **Dead CSS out:** `.art` and its `af1–3` keyframes, `@keyframes dep` and `@property --d`, the scroll-driven `rv` reveal (cancelled by a later rule), the overridden first Docs tab block and its stale font size. Computed styles of every homepage element are compared before and after at four widths: no visible difference. | — |
| 9 | Craft 10 | **Depth darkening kept under reduced motion and Reduce motion**, as the layout and motion record says: it is a colour tied to the scroll, nothing moves. | `depth-dark.css` |
| 10 | Craft 2 | **The h1 scramble starts when the drop lands**, so the headline is never moving and unreadable at once. Both effects stay, at their lengths. | existing scramble |
| 11 | Craft 9 | **Reveals that do not blink.** Sections already in view at hydration (a mid-page reload, a deep link) stay shown; everything below the fold still reveals as before. With CSS smooth scrolling gone (row 7), a deep link no longer glides past sections that then reveal on the way. | `Reveal.tsx` |
| 12 | Copy | **Owner-approved lines restored:** the hero support line ("Build tools, servers, GPU projects or hardware. Earn Ore for approved work and spend it on your next build.", copy record follow-through 1), the heading "Community Eras" (follow-through 5) and the voice pass's Era lead. The 10% figure in follow-through 5 is not restored (owner list). The pinned Era heading in `e2e/homepage.spec.ts` is updated, the only test edit. | `heroCopy.support` |

The nav RSVP was checked live at 1440 in both themes, with and without motion: one filled button on the first screen (the nav RSVP is the quiet paper button while the hero RSVP is in view). The critic's two filled buttons came from a capture taken before the observer ran; no change.

## Left out, and why

- **Blocked by existing browser tests, which this pass may not edit:** the product's `track-*` sprites in place of wrench, gear, cpu and board (`the cards use the first site's pixel icons` pins `#i-wrench`), and redrawing the Levels rail with "Requisition" once (`six stops, requisition markers`). Each needs the test changed with the owner's approval.
- **Not done, the owner prefers keeping the effects:** visual 2's corner brackets on the hero frame only (it would also drop the magnetic button corners' light-up); visual 4's ASCII in the hero only and deleting the footer ghost wordmark; visual 6's removal of the card hover lift; visual 4's labels in body type instead of the lit pixel label. Each would cut or tone down an effect.
- **Next pass (commit budget):** the visual critique's structural items that keep every effect: one left edge for headings, leads, notes and rows (the hero stays centred); no counters that number nothing (TRACK 01–04, Toolbelt STEP 01–04 as an ordered list, Era 01–03, How it works STEP 01–06, the "//" Research chip, the inert "◍ EN", the footer's invented "Sheet 001/001" and "Rev A"); the worked example as one Jersey 10 line `49 h × 10 Ore = 490 Ore → Raspberry Pi 5` beside the belt's existing photo; and the copy critique's meaning-exact rewrites. Also the craft critique's tap-to-pause for the belt on touch, one shared pointer listener, the duplicate `lg-lamp`, font subsets, scoping `platform.css`, a breakpoint scale and its three new interactions.
- **Owner decisions (proposals only, unbuilt):** the Era bonus number and example; "your rates start low"; the Requisition and Flagship wording; the Toolbelt "25 approved hours" wording; "RSVP NOW" above "Not open yet"; the headline; the hero margin note "Build / Learn / Ship / Together"; shortening the origin column; Field Zine paper sheets; the one-sided hero; the mole's walking area and the Docs tab's layer above the mole (craft 6 suggests z 26).

## States

- First paint: system reduced motion, stored Reduce motion, both, neither, storage blocked (the script treats it as not stored), no JavaScript (the server's paused default stays: the page renders still and complete).
- Themes: dark and light; colour-vision palettes and stronger contrast read the same tokens.
- Touch and fine pointer: a fine pointer keeps the card hover and the faint-until-lit depth markers; touch screens get no stuck card state and readable resting markers.
- Anchors: nav links, the mobile menu, deep links on load, with Lenis and with native scrolling.

## Responsive and accessibility

- 1440, 834, 390 and 320 in both themes: no sideways scroll. Toolbelt is 4, then 2 (701–1024), then 1 column. Hero ASCII stays out of the text from 640 to 1359.
- Headings, landmarks, focus order, 44px targets and the visible focus rule are unchanged. One filled button per screen.
- Reduced motion and Reduce motion stop every entrance, reveal and loop as before; the depth shade follows the scroll with nothing moving. Forced colours: the depth text keeps its system colours; ASCII stays hidden. Hide background grid and the decoration choices behave as before.

## Acceptance

1. A Playwright probe at 1440 finds the h1's opacity never drops after it first reaches 1 (the 860ms blink is gone), with and without the motion preference.
2. A tap on a Tracks card on an emulated iPhone leaves no transform or shadow; a mouse hover still slides the card up-left with its hard shadow.
3. On touch, depth numerals and labels rest at `--mut`, at least 3:1, in both themes; with a fine pointer they rest at 3% as before.
4. Toolbelt is 2 × 2 at 834; hero ASCII overlaps no hero text from 640 to 1440.
5. Computed-style comparison shows the dead-CSS commit changes nothing visible.
6. Reduced motion: the depth shade still darkens with scroll. A mid-page reload shows no reveal blink. The h1 scramble begins after the drop lands.
7. After screenshots at 1440, 834, 390 and 320 in both themes, the 1440 first screen with reduced motion and the touch check in `R/ui-shots/homepage-v2/after`, with a horizontal-scroll report.
8. `bun run typecheck`, ESLint on changed files, `bun run design-debt` (no rise), the homepage and public unit tests, `e2e/homepage.spec.ts` and the homepage parts of `e2e/accessibility.spec.ts` with axe pass.

## Pre-flight

Identity lock: existing tokens, faces, sprites and photo. Anti-slop: no new eyebrows, gradients or glows; no em dashes; every effect kept, its failure cases fixed. Copy: rewrites keep each meaning; restored lines are owner-approved. Self-critique (1 to 4): hierarchy 3, distinctiveness 3, consistency 4, accessibility 4, density 3, states 4, copy 3, buildability 4: 28 of 32. Hierarchy and copy stay at 3 because the left edge, the counters and the larger copy cuts wait for the next pass or the owner.

## Skills

frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations, svg-design, pixel-art-sprites and pixel-art-animator were loaded. The motion skill set the rules used here: gate hover behind a pointer query, never animate layout properties, sequence effects that compete, respect reduced motion without removing meaning. The SVG, sprite and animator skills gave no work: no SVG, sprite or frame changes.

## Build handoff

Built in this branch by the same pass, one commit per row of the change table. Owner decisions above stay open.
