# Homepage Levels section on the dashboard's paper

**Status:** 13 Dec 2026, working brief for one test of the "bridge" idea on `design/homepage-sheet-levels`. Not reviewed by the owner. A record once built; the [design system](../../docs/design/system/design-system.md) stays the authority.

**Surface:** the Levels and rewards section of the public homepage only (`#progression`): `app/_components/home/LevelsAndRewards.tsx` and its rules in `app/home.css`. Nothing else on the page, not the signed-in dashboard, not the Docs.

**Binds to:** [`homepage-loadout-fit.md`](homepage-loadout-fit.md), [`homepage-less-vibed.md`](homepage-less-vibed.md), [`homepage-layout-motion-record.md`](homepage-layout-motion-record.md), [`boxed-paper-ui.md`](boxed-paper-ui.md) and [`project-page-loadout.md`](project-page-loadout.md), whose Loadout sheet and Track level panel this section borrows from. No new colours, fonts, sprites, dependencies or schema. No new fact, number, date or eligibility wording.

## Design read

A visitor who later signs in should recognise the level display: one wavy paper sheet with flat sunk compartments, a segmented bar, `LV.n` as ink figures, labels in the muted ink. The homepage keeps its own atmosphere around the sheet (grain, depth markers and numerals, the ASCII drift, the section reveal, the marker entrance). The heading and lead stay on the page ground, as on every other section; only the rail and the savings rules sit on the sheet.

## Changes

| # | Part | Change | Reused from the dashboard |
| --- | --- | --- | --- |
| 1 | Sheet | The rail and the savings rules sit on one paper sheet with the wavy edge, soft shadow and the edge "boil" on hover (same guards as the platform: pointer hover, motion allowed, no contrast preference). | `.pf-paper` recipe in `styles/platform/paper.css`, stock values in `styles/platform/tokens.css` |
| 2 | Two compartments | "Track level" (the meter and the rail) and "Savings" (the four rules), each a flat tint of the sunk paper, headed in Pixelify 16px. | `.pf-ld-box`, `.pf-ld-heading` |
| 3 | Segmented bar | A 20-cell bar above the rail, one cell per level in a track (LV.1 to LV.20). The six cells for the Requisition levels are filled in ink; the others are outlined. It marks where the six stops sit on the scale. It shows no progress and no hours, so no sample value is invented. `aria-hidden`, as on the platform. | `.pf-wb-meter` |
| 4 | Level figures | `LV.n` on the rail is set in the figure face (Jersey 10) in ink, 36px, as `pf-z-figure` is. The word under it is muted. | `.pf-z-figure` |
| 5 | Markers | The medal sits in a square slot with a 2px ink edge on paper, as a packed slot does. Same 64px size, same sprite for all six stops. | `.pf-ld-slot` |
| 6 | Savings rows | The four rows read as the platform's level rows: label in the muted ink, value in semibold, dashed hairlines between. Same words, same ids. | `.pf-wb-level` |
| 7 | Footer link | 44px high target. | — |
| 8 | Narrow six-column widths | From 701 to 800px the word under each level is 14px, so "Requisition" stays whole; the sheet and compartments take less padding up to 900px. | — |
| 9 | Forced colours | The arrows between stops, which drew in the page ink only, take the system text colour. The filled bar cells do too. | `.pf-wb-meter` forced-colors rule |

Not changed: every word of the lead and the rows; the six stops, their arrows, the 64px markers and the entrance animation; the ASCII drawing and its drift; the depth marker above; the reveal; the section order and ids.

## Left out, and why

- **Per-level hours and a "Hours to next level" value.** The page states one hour figure (LV.20 at about 275 approved hours); a sample value on a public page would be an invented number. The platform's real figures live in the product, not here.
- **The `requisition-ii` and `requisition-master` medals.** They would imply Requisition tiers the Docs do not describe. All six stops keep the one medal.
- **The ore cart and rail sprites.** The stops' arrows are pinned by `e2e/homepage.spec.ts` ("Track XP and levels follow main"), so the rail pieces cannot replace them, and the Ore gem has no place in this section's text.
- **Track colours and the track drawings.** The section is about levels in any track, so no track is named.

## States

- Dark and light (the homepage's own switch, `#theme`), with the platform's two paper stocks.
- Reduced motion, Pause motion, Hide background grid and Hide extra markings: the sheet is static; the hover edge boil only runs with a fine pointer, motion allowed and no contrast preference.
- Forced colours, `prefers-contrast: more`, Stronger contrast: no decorative edge; a 1px current-colour border instead; the filled cells and the arrows take system colours.
- Reading size 125 to 200 and More spacing: the rows stack on phones as before.
- Phones: the rail is the vertical list it was, inside the sheet.

## Responsive and accessibility

- 1440, 834, 390 and 320 wide: no sideways scroll; "Requisition" must not break mid-word at 701 to 900.
- Heading outline: two `h3` under the section's `h2`. The meter is hidden from assistive technology; the group "Field Requisition milestones" still lists the six stops as text.
- Contrast: ink on paper in both themes, muted labels at 4.5:1 or better.
- Footer link at least 44px high; focus rings unchanged.

## Risks

- The paper values are copied into `home.css` under `#progression`, as `docs.css` copies them for the Docs, because `tokens.css` reaches only `.pf`. `app/docs/paper-tokens.test.ts` guards the Docs copy, not this one: if the platform's paper stock changes, change this block too.
- Another branch edits the Toolbelt section in the same file. Every rule here is scoped to `#progression`, and `.facts`, which Toolbelt shares, is only styled through that scope.

## Acceptance

1. The section shows the sheet in both themes at the four widths, with the effects above intact.
2. `e2e/homepage.spec.ts` passes unchanged (six stops, 64px markers, arrows, four facts, section order).
3. `bun run typecheck`, ESLint on changed files, `bun run design-debt` (no rise), the homepage unit tests and axe on the homepage pass.
4. Before and after shots at the same sizes in `R/ui-shots/homepage-v3/levels`.

## Skills

frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations, svg-design, pixel-art-sprites and pixel-art-animator were consulted. The motion skill set the hover boil (the platform's own, short, off under reduced motion). The SVG, sprite and animator skills gave no work: no SVG, sprite or frame change.
