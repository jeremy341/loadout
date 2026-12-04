# Field Zine: the participant theme

Owner request, 3 December 2026: the signed-in platform follows the sponsor zine. Paper sheets are built ([boxed-paper-ui.md](boxed-paper-ui.md)); this brief adds the zine's page, type, ornaments and page structure. The result is written down in [the theme document](../../docs/design/system/ui-theme.md), which owns the values.

This replaces one line of the paper-sheets brief: page layout may now follow the recipes in the theme document instead of staying as it was. Navigation, routes, copy, rules and controls stay.

## Design read

A working tool for teenage builders that looks like the program's own zine: cream sheets on a gridded beige desk, pixel headlines, blunt figures, square ink step badges. The zine is a poster; the platform is used daily, so ornament is rare and nothing new moves.

Direction: print zine on engineering paper. Direction check: without the logo it is still recognisable by the wavy sheets, the pixel headlines with rust sub-headings and the square ink badges.

## Scope

- Surfaces: participant shell, focus frame and sign-in (`.pf-workbench`, `.pf-focus`, `.pf-signin`).
- Unchanged: homepage, public Docs, Docs inside the shell (keeps the plain `.pf` page), reviewer host.
- Shared foundation only. Page layouts are restyled per area with the same class names.

## Components

| Piece | Change |
| --- | --- |
| Page layer | One fixed, static layer behind the shell: beige gradient, one soft gold glow, 24px grid. Dark mode is the same in graphite, much fainter. |
| `PageHeader` | The h1 is the zine title (`pf-z-title`), with an optional `accent` phrase. Titles longer than 40 characters step down one size. |
| `Panel` | Title is the sheet heading: pixel 700, 18px, rust. |
| `EmptyState` | Always a paper sheet; optional decorative sprite. |
| Tabs | No full-width hairline; the open tab keeps one rust rule. |
| Sidebar | The text wordmark "LOADOUT" in Jersey 10 (owner, 3 December 2026; the pixel art was tried and removed). |
| `zine.css` | Existing class names kept. Added: sheet, split, list, steps, form, track ink, ornament, sticker. |

## States

Loading, empty, error and success behaviour is unchanged. Empty states change surface only. Status colours stay semantic and always come with words.

## Responsive

- Title 34px, 44px from 700px. Figures 52px. Both follow the reading size but are capped by viewport width, so 200% does not overflow at 320px.
- Two-column recipe collapses below 900px.

## Motion

None added. No reveals, no floating ornaments, no page transitions. Existing 120ms and 180ms feedback stays.

## Accessibility

- Text colours pass 4.5:1 on every ground, including the darkest page corner and the glow. The zine's brighter rust is used only for large figures on paper (3:1 rule).
- Hide background grid removes the grid lines and keeps the paper colour. Strong contrast and forced colours remove the whole page layer.
- Hide extra markings removes decorative sprites. 
- Sprites are `alt=""`. Focus rule unchanged.

## Acceptance

Both themes; 1440px and 390px; no horizontal scroll; typecheck, lint, design-debt (no count rises) and `bun test components/ui` pass; reviewer host styles are not loaded or changed.

## Skills loaded

`frontend-design-ui-ux`, `frontend-design`, `design-taste-frontend` (its landing-page rules do not apply to product screens), `emilkowal-animations` (result: add no motion), `svg-design` (no new SVG), `pixel-art-sprites` (integer scale, nearest neighbour, existing art), `pixel-art-animator` (no frame animation).
