# Public homepage: the Toolbelt section as a paper sheet

**Status:** 12 Dec 2026, working brief for one test on `design/homepage-sheet-toolbelt` (from `design/homepage-loadout-fit`). A bridge test: how close can one public section get to the signed-in dashboard before the rest of the homepage follows? Not reviewed by the owner. The [design system](../../docs/design/system/design-system.md) stays the authority.

**Surface:** the Toolbelt section of `/` only: `app/_components/home/Toolbelt.tsx` and one new stylesheet, `app/toolbelt-sheet.css`, imported by the component. No shared homepage file is edited, so Levels and Rewards (worked on in a parallel branch) does not conflict. Tracks, How it works, Eras and every other section are untouched.

**Binds to:** [`homepage-less-vibed.md`](homepage-less-vibed.md) (effects stay), [`homepage-loadout-fit.md`](homepage-loadout-fit.md), [`project-page-loadout.md`](project-page-loadout.md) (the Toolbelt look this copies), [`boxed-paper-ui.md`](boxed-paper-ui.md) and [`homepage-copy-record.md`](homepage-copy-record.md). Existing tokens, faces and sprites only. No new colour, font, sprite, dependency, fact, number, date or eligibility wording. Draft values stay labelled.

## Design read

The section used four hairline boxes and a ruled list, like every other homepage section. The product's Toolbelt is different: one wavy paper sheet, flat sunk compartments on it, and slots with a 2px ink edge. The test is to draw the same explainer in that language and keep the homepage's own atmosphere around it (the pit marker, the scrambled h2 with its corner brackets, the lead, the page grain and grid).

## What changes

- **One sheet.** The steps and the rewards sit on one wavy-edged paper sheet, centred, 980px at most. The edge is the platform's four cut-paper strips as a mask on a decorative layer; the shadow is the platform's drop shadow. The paper and sunk values, the shadow and the four edge shapes are copied from `styles/platform/tokens.css` under `#toolbelt`, as `app/docs.css` does for the public Docs, because the platform's own copies only reach `.pf`. `app/toolbelt-sheet.test.ts` fails if the copy drifts.
- **Compartments.** Two flat sunk boxes on the sheet, as on the project page's Loadout sheet: the four steps, and the rewards.
- **Steps as slots.** Each step is a slot: paper with a 2px ink edge, the STEP label in an ink tag (neutral ink; the steps belong to no track, so no track colour), the title in the display face at 18px, the text in the 15px UI face. They keep `card` and the staggered reveal and hover light-up that hang on it. Two by two from 640px, one column below.
- **Rewards.** A "Rewards" heading (new visible copy; it is the product's own word for these amounts) leads the compartment. The Ore gem (the existing `#i-ore` sprite, as How it works uses it) sits in an 80px slot at whole-number size (48px on phones). The two rewards are a term list in the product's `dt` muted, `dd` 15px rhythm. "Working numbers." follows as the 14px muted hint the product uses for its own provisional note, inside the sheet, next to the numbers it labels.
- **Withheld on purpose.** The product shows "N of M slots in use" and an "Empty slot" dashed box. The slot count is not public on the homepage, the FAQ or the Docs, so printing it would publish a new number. Neither is drawn. This is the one deliberate departure from the original goal list; the owner can decide whether a count belongs on the public page.

## States and fallbacks

- Light and dark follow `.home:has(#theme:checked)`, as every homepage section does.
- Forced colours, `prefers-contrast: more` and the strong and system contrast switches drop the cut edge and shadow for a real 1px border, as `styles/platform/paper.css` does. The hover edge boil is not ported (it needs a global `@property` the homepage does not load).
- Reduced motion and paused motion: the existing rules key on `.row > .card`, which the steps keep.
- Targets: nothing in the sheet is a control. Focus rings on the page's own controls are untouched.
- Reading size 150 and 200: one column, no fixed heights, long words wrap.

## Acceptance

Facts, numbers, the 25 approved hours wording and the "Working numbers." label are unchanged and in the same order. No horizontal scroll at 320, 390, 834 and 1440 in light and dark. Typecheck, lint on changed files, `bun run design-debt`, homepage unit tests, the homepage Playwright specs and axe on `/` pass. Before and after captures are in the audit folder `ui-shots/homepage-v3/toolbelt/`.
