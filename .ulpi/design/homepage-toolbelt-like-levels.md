# Homepage Toolbelt drawn like Levels and rewards

**Status:** 13 Dec 2026, working brief on `design/homepage-loadout-fit`, requested by the owner. Not reviewed by the owner. A record once built; the [design system](../../docs/design/system/design-system.md) stays the authority.

**Surface:** the Levels and rewards (`#progression`) and Toolbelt (`#toolbelt`) sections of the public homepage: `app/_components/home/LevelsAndRewards.tsx`, `app/_components/home/Toolbelt.tsx` and the paper-sheet block in `app/home.css`. Nothing else on the page.

**Binds to:** [`homepage-sheet-levels.md`](homepage-sheet-levels.md), which this brief supersedes where it differs, and [`homepage-less-vibed.md`](homepage-less-vibed.md) (the effects stay). The rejected Toolbelt bridge test was removed on 13 Dec 2026 (see git history). No new colour, font, sprite, dependency, fact, number, date or eligibility wording.

## Design read

The two sheets had grown apart: Levels sat on a 1080px sheet with 16px headings and dashed rows, Toolbelt on a 980px sheet with its own copy of the paper stock, 18px headings and a different rewards layout. A visitor reading down the page should meet one sheet language. Toolbelt now reuses Levels' classes and values instead of keeping its own.

## Changes

| # | Part | Change |
| --- | --- | --- |
| 1 | Levels: Track level bar | The "Track level" heading, the 20-cell bar and the LV.1 and LV.20 end labels are removed with their styles. The rail compartment holds only the six stops and has no heading; Savings keeps its heading. |
| 2 | One definition | The paper stock, edge shape, shadow, compartments, heading, rows, slot, hover boil and the contrast and forced-colours fallbacks are written once in `home.css` under `:is(#progression, #toolbelt)`, with the class names `lv-sheet`, `lv-box`, `lv-heading` and `lv-slot`. `app/toolbelt-sheet.css` is deleted; `app/paper-sheet.test.ts` (was `toolbelt-sheet.test.ts`) checks the shared block against the platform tokens and fails if Toolbelt gets a paper copy of its own. |
| 3 | Toolbelt composition | h2 and lead on the page ground, then one sheet at the Levels width, then two flat sunk compartments with the Levels padding and gap. |
| 4 | Steps | The four steps keep `card` (reveal and hover light-up) and become ink-edged paper slots (`lv-slot`), two by two, one column up to 700px. STEP tag, 16px Pixelify title, 15px text. |
| 5 | Rewards | The compartment starts with the Ore gem in a 64px ink-edged slot (the Levels medal's slot) beside the 16px "Rewards" heading. The two rewards are `dl.facts` rows: muted 14px label, semibold 15px value, dashed hairlines, the same 190px label column as Savings. "Working numbers." follows as a 14px muted line. |
| 6 | Reading size 150 and 200 | The rows of both sheets stack, label over value, at any width. |

Wording is unchanged everywhere, including the 25 approved hours line, "Rewards" and "Working numbers.". LV.20 at about 275 approved hours, the 20% level discount, the 40% combined cap and the 13 to 18 age range are not touched.

## Left out, and why

- **"N of M slots in use" and an "Empty slot" box.** The cap of 2 is not stated publicly, so neither is drawn.
- **A heading over the rail.** The owner asked for the Track level heading to go with the bar; the h2 and lead already introduce the rail.
- **The hover boil on a second copy.** There is one rule, so both sheets boil the same way and for the same guards (fine pointer, motion allowed, no contrast preference, motion not paused).

## States

Dark and light, reduced motion and Pause motion, Hide background grid, forced colours, `prefers-contrast: more` and the Stronger and System contrast switches (plain 1px border, no cut edge, no shadow), reading size 125 to 200, and phones (one column, 44px footer link on Levels). The step cards keep their transform and glow on hover under the page's existing rules.

## Acceptance

1. Levels has no bar, no end labels and no "Track level" heading; the six-stop rail, the arrows and the four Savings rows are unchanged.
2. Toolbelt reads as the same sheet as Levels at 1440, 834, 390 and 320 in both themes, with no sideways scroll.
3. `e2e/homepage.spec.ts`, `accessibility.spec.ts`, `ore-currency.spec.ts`, `depth-darkness.spec.ts`, `prize-belt.spec.ts` and `display-preferences.spec.ts` pass unchanged; axe on `/` is clean.
4. Typecheck, ESLint on changed files, `bun run design-debt` (no rise) and the unit tests pass.
5. Before and after shots in `ui-shots/homepage-v4/levels` and `ui-shots/homepage-v4/toolbelt`.

## Skills

frontend-design-ui-ux, frontend-design, design-taste-frontend and emilkowal-animations informed this pass (no new motion; the existing boil and reveals are reused). The SVG, sprite and animator skills gave no work: no SVG, sprite or frame change.
