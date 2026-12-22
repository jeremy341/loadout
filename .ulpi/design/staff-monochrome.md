# Staff area: strict black and white, on Orchard's principles

> **Look superseded 20 Dec 2026 by `reviewer-orchard-layout.md`** (Orchard UI layout in LOADOUT's colours). Its radius scale, concentric corners, bold budget, status shapes, states and contrast thresholds carry over; the black and white palette and `bun run staff-mono` (now `staff-palette`) do not.

**Status:** phase 1 (foundation). Scope: the `/reviewer` area. Tokens, shell and shared primitives only; screens are restyled by the later phases against the names below.

**Supersedes (look only):**

- `reviewer-desk-contrast.md`: its colour-tone rules are gone (no tones have colour any more). Its acceptance thresholds are carried over below and still bind.
- The look of `reviewer-shell-v2.md` and `reviewer-pixl-port.md`: they say "Pixl's quiet look" and `hc-*` colour tokens. Their layout, nav model, roles, rail behaviour, keyboard rules and accessibility rules all still stand.
- `fulfilment-desk.md`: unchanged. The desk keeps its content and flow; only its colours and corners change.

## Design read

A staff tool read for hours by a few dozen people. The only colour on screen is evidence people judge from (screenshots, project covers, avatars); everything we draw is grayscale. Hierarchy comes from weight, tone, shape and whitespace. Dials: variance 2, motion 2, density 7. Register: product. Light is white surfaces with black ink; dark is neutral-gray surfaces (frame `#171717`, card `#212121`, hover `#2b2b2b`, selected `#333333`) with soft off-white ink, never pure black on pure white. No hue anywhere in the chrome.

The design principles come from Hack Club's Orchard dashboard (`apps/frontend/DESIGN.md`). Orchard is AGPL-3.0: only principles and numbers are used here. No code, CSS, components or fonts are copied.

## Principles applied

1. One radius scale. Panel 18, card 14, control 10, inner tile 8 px. An inner surface near the corner of an outer one uses `outer - gap`, never an equal radius.
2. Continuous corners: `border-radius` plus `corner-shape: superellipse(1.4)`; nominal radii are multiplied by `--corner-scale` (1.25 where `corner-shape` exists, 1 elsewhere, so old browsers get plain round corners). Circles (dots, avatars, the switch) stay round.
3. Hairlines, not boxes: a 1px low-alpha border drawn once, plus a soft layered shadow for lift. No card inside a bordered card (a nested `.hc-card` loses its border and shadow and sits sunken).
4. 4px grid: 4, 8, 12, 16, 24, 32, 48, 64. A container's padding is at least 1.5x the gap between its children.
5. Dense: 32px controls, 14px body, 36px nav rows.
6. Hierarchy from weight and tone, not size. Three weights (400, 500, 600) and three text tones (`--fg`, `--fg-muted`, `--fg-faint`).
7. Bold budget: semibold (600) is for the page title and for genuine problems (`.hc-problem`, danger badges, danger buttons). `font-bold` and `strong` in chrome render as medium.
8. Tabular numbers everywhere in the shell.
9. One primary button per view. Everything else is secondary (`hc-btn-outline`), ghost or danger. Table row actions are not primary.
10. Every state is designed: rest, hover, pressed (scale .96), focus-visible, disabled, loading (`aria-busy`), empty, error.
11. Motion moves only `transform` and `opacity`; colour changes are 100ms. Reduced motion zeroes durations.
12. Highlights never touch: at least 4px between rows that can be selected while another is hovered (rail rows are 4px apart).
13. Glass only for floating chrome (menus, popovers, tooltip, command palette). The top bar stays opaque (a blur would also make it the containing block for the fixed approval message).
14. Cut decorative copy. Uppercase eyebrows and table heads are sentence case.

## Tokens

All names live in `reviewer-dash/app/_ui/tokens.css`. Existing variable names are kept and remapped, so nothing breaks. Each token has one definition using `light-dark()`; `color-scheme` is set by the theme (default dark, light when the OS asks for it under "system" or when forced).

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--background` | `#f5f5f5` | `#171717` | page frame |
| `--surface` | `#ffffff` | `#212121` | cards, menus, dialogs |
| `--surface-hover` | `#efefef` | `#2b2b2b` | hovered row or control |
| `--surface-active` | `#e6e6e6` | `#333333` | selected row, pressed control (new) |
| `--sunken` | `#f2f2f2` | `#191919` | inputs, table heads, trays |
| `--text` (`--fg`) | `#0a0a0a` | `#e8e8e8` | primary text |
| `--secondary` (`--fg-muted`) | `#4d4d4d` | `#b0b0b0` | secondary text |
| `--muted` (`--fg-faint`), `--placeholder` | `#666666` | `#9e9e9e` | tertiary text, icons, placeholders |
| `--border` | black 10% | white 14% | decorative hairline |
| `--border-strong` | black 22% | white 30% | rings on floating chrome |
| `--control-border` | `#808080` | `#7d7d7d` | inputs, checkboxes, switch (3:1) |
| `--primary` | `#0a0a0a` | `#e8e8e8` | the one solid fill |
| `--on-primary` | `#ffffff` | `#000000` | words on it |
| `--primary-hover` | `#2e2e2e` | `#d2d2d2` | hovered primary |
| `--accent`, `--primary-text` | = `--text` | = `--text` | links, focus, ink-coloured words |
| `--hc-red/orange/yellow/green/cyan/blue/purple` (+ `-ink`) | grays | grays | kept as names only; every hue is a gray now |
| `--focus-ring` | 2px `--text`, 2px gap | same | every focus-visible |
| `--shadow-raised/floating/overlay` | soft layered black | stronger black | lift |

Contrast, measured on page, card, sunken, hovered and selected surfaces in both themes: `--text` 10:1 or more, `--secondary` 5.8:1 or more, `--muted` 4.7:1 or more (text and placeholders), `--control-border` 3.0:1 or more (WCAG 1.4.11), focus ring 3:1 or more. Dark never goes below `#121212` in the chrome: pure black reads as a hole and makes white text glare. The `reviewer-desk-contrast.md` thresholds still hold: words 4.5:1, meaningful icons and focus outlines 3:1, axe reports no colour-contrast violation.

### Radius scale

`--r-panel` 18, `--r-card` 14, `--r-control` 10, `--r-tile` 8 (each times `--corner-scale`). Legacy names: `--radius-lg` = card, `--radius` = control, `--radius-sm` = tile. `--r-inner(outer, gap)` is documented as `max(4px, outer - gap)`; the shell publishes `--outer-r` on cards.

### Status is never colour

Status shows as a word, plus a shape, plus weight. The shape comes from CSS keyed on `data-tone` (badges) or `data-state` (dots), so the TSX API is unchanged.

| Meaning | Shape | `data-tone` (badge) | `data-state` (dot) | Weight |
| --- | --- | --- | --- | --- |
| Done, healthy, approved | filled disc | `success` | `done` | regular |
| In progress, waiting on someone | half disc | `warning`, `yellow` | `partial` | regular |
| Queued, informational | ring | `info`, `cyan` | `active` | regular |
| Not yet connected, credited, sample | dashed ring | `purple` | `idle` | regular |
| Problem, rejected, blocked | filled diamond; the badge itself is inverted (ink fill) | `danger` | `problem` | semibold |
| Cancelled, withdrawn | strike-through word (`.hc-strike`) | none | none | regular |
| Plain label | no mark | `neutral` | none | regular |

Callouts: danger has a 2px solid ink border; warning has a dashed border; info and success have a hairline. The word and an icon always say what it is.

## Components and classes

The primitives are the existing `hc-*` classes (see the generated list in the report). New in phase 1: `hc-problem`, `hc-strike`, `hc-dot[data-state]`, `hc-skeleton`, `hc-spinner`, `hc-btn[aria-busy]` loading state, `hc-btn-secondary` (alias of outline), `hc-rv-floating` (glass look for any new floating panel), `hc-nav-link[aria-current]`/`[data-active]` as the selected row (quiet fill, medium weight, edge bar; never a black slab).

Selected is its own token (`--surface-active`) and never `--primary`. Solid ink is reserved for the one primary button, the danger badge and tooltips.

## States

Rest, hover, pressed (scale .96, 100ms), focus-visible (solid 2px ink ring with a 2px gap; inset by -2px inside scrollers), disabled (fill drops to sunken, text to faint, no shadow), loading (spinner shape plus `aria-busy`), empty (`hc-empty`: words, one action, no coloured tile), error (danger callout, danger badge, `.hc-problem`).

## Responsive and accessibility (unchanged rules)

The 57px top bar, the 40px rail rows, the 44px targets at 760px and below, the reading-size min-height rules and `calc(... * var(--reviewer-reading-scale))` sizing all stay. The skip link, `aria-current`, `aria-expanded` and keyboard behaviour of the rail are untouched.

Content imagery (evidence screenshots, project covers, user avatars, chart plots) keeps its own colour on purpose: reviewers judge from it. Only the chrome is monochrome. Chart series colours are decided by the screen phases.

## Acceptance

1. `bun run staff-mono` (script added in this phase) finds no hue in staff CSS.
2. A computed-style sweep of the home, fulfilment list, an order page and a table page finds no coloured `color`, `background`, `border`, `outline` or `fill` outside content imagery.
3. axe: no violations on those pages, light and dark, 1440 and 375.
4. `bun run lint`, `bun test` for touched tests, typecheck no worse than `origin/main`, `bun run design-debt` not raised.
5. The fulfilment, reviewer and role Playwright specs still pass.
