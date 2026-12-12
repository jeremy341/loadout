# Discovery screens: LOADOUT feel pass

Status: scoped brief, 11 December 2026. Binds to [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md) and [Field Zine](../../docs/design/system/ui-theme.md). No new features, data, tokens, fonts, dependencies, sprites or policy. The owner project page (`projects/[id]`) is out of scope.

Surfaces: Explore (list and a public project), Ideas (board and one idea), a track page, the Projects list, Expeditions (list and one expedition, now under `/dashboard/shop/expeditions`; the old addresses only redirect) and the participant 404.

## Design read

Discovery for teenage builders on a laptop or phone, inside the paper workbench. The screens already use the sheets, pixel headings and track covers. What is left is where a screen reads like any tool: a bare number, a pressed toggle dressed as the main button, a nested box, a level sheet without the track's own drawing. Register: product. Variance low, motion none, density unchanged.

## What feels generic or off (from the before shots, 1440, 390 and 320, both themes)

| Screen | What is off | Change |
| --- | --- | --- |
| Track page | The level sheet is a number and cells with nothing that says which track it is. The owner's track drawings exist for exactly this. | The track's zine drawing (`TrackIcon`, 64px) stands beside the `LV.n` stamp. Decoration, `alt=""`; the track name stays the title. |
| Projects list | Each card ends in a bare "0 M". Nothing on the card says it is depth. | A small muted "deep" after the figure, so it reads "12 M deep", the same word as the core box's idea of depth (1 M per approved hour). Screen readers keep the existing hours sentence. |
| Projects, first empty state | The welcome sheet holds the empty state as a second tinted box: a box in a box. | One sheet: the inner empty state loses its tint and padding inside the welcome sheet. |
| Public project (`explore/[id]`) | A saved project's Save button and a given kudos turn into the yellow (dark: blue) accent plate, so the page shows two or three filled buttons next to Post comment. | On state keeps the paper box: solid star or heart, the word, and a 3px rust inset lower edge, the same mark as a chosen filter. Post comment stays the one filled button. |
| Expedition page | The reward says "30 Ore" with no gem; everywhere else Ore carries the gem. | The Ore gem sits before the reward when the reward has Ore. Rewards without Ore show no gem. |
| Explore on phones | 132px covers make each card about 370px tall; 21 cards are an 8,000px wall. | Below 560px the cover is 96px. The sticker and letter still show (the letter only drops under 80px). |
| Ideas board, own idea | Without vote arrows the own idea shows "2 Your idea": a lone number. | The own idea says "Score 2" in words; other ideas keep the arrows around the number. |

Left as they are, because they already carry the identity and work: the Explore cards (notebook covers, kudos, star), the idea sheets, the expedition cards and step list, the 404 map, all find lines and tabs. The Expeditions "Sample preview" callout is a policy notice and stays.

## Assets reused

`public/loadout/sprites/track-{tools,systems,compute,hardware}.png` through `TrackIcon`; `public/loadout/sprites/ore.png` with the existing `pf-ore-icon` rule. No new sprite, so `check-sprites` is unaffected.

## States

Every existing state keeps its text: Explore empty, no match, saved none, saved no match; Ideas empty open board, no match, taken and closed; own idea with and without applications; track at LV.0 and MAX; Projects empty and paged; Expeditions locked, in progress, done, no match; the 404 path. Saved and kudos keep `aria-pressed` and their names.

## Responsive and accessibility

- No sideways scroll at 320, 390 or 1440, both themes. Targets stay 44px.
- The track drawing wraps with the stamp on narrow screens and never pushes the discount off the sheet.
- The new words are real text in muted ink (at least 4.5:1 on paper, both themes). The sprite and the gem are decoration.
- Forced colours: the on-state edge uses Highlight. Strong contrast keeps plain borders. No motion added; reduced motion unchanged.

## Acceptance

1. Public project page: one filled button (Post comment) whether or not the project is saved or given kudos.
2. Track page shows the track drawing in the level sheet; the track-page spec still passes.
3. Projects cards read "N M deep"; the empty state is one sheet.
4. Expedition reward with Ore shows the gem.
5. Explore at 390 is shorter than before with the same cards.
6. Typecheck, ESLint on changed files, design-debt (no rise), the covering browser specs and axe pass.

## Skills

frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations, svg-design, pixel-art-sprites and pixel-art-animator were loaded. The last four gave no work: no motion, no SVG change and no new or changed sprite.
