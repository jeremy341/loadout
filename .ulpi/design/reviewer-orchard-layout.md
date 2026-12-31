# Staff area: Orchard UI layout in LOADOUT's colours

**Status:** owner asked 20 Dec 2026 ("fully redo the layout, restyle it in Orchard UI ... for the colours we will use LOADOUT colours"). Scope: the `/reviewer` area (`app/(reviewer)/reviewer/**`, `reviewer-dash/app/_ui/*`, `reviewer-dash/app/_components/*`). Look only: no review logic, data, routes, roles or copy change.

**Supersedes (look only):** `staff-monochrome.md` (its strict black and white is replaced by LOADOUT's colours; its radius scale, concentric corners, bold budget, status shapes, states and contrast thresholds carry over). The nav model, roles, rail behaviour, keyboard and accessibility rules of `reviewer-shell-v2.md`, `reviewer-pixl-port.md` and `fulfilment-desk.md` still stand.

## Design read

A staff tool read for hours by a few dozen people. Orchard UI 3.0 (Hack Club's Orchard dashboard, `apps/frontend/DESIGN.md`) supplies the structure: a tinted frame, a sidebar that floats on it as its own sheet, quiet pages built from sheets with hairline rings, one primary action per view, hierarchy from weight and tone, and status shown as words and shapes in a status colour. LOADOUT supplies every colour: the graphite canvas and plate in the dark, the beige page and cream paper in the light, blue (dark) or rust (light) as the one accent, the yellow primary button in the light, and the Field Zine status colours. Dials: variance 3, motion 2, density 7. Register: product.

Orchard is AGPL-3.0: only its principles and numbers are used. No code, CSS, components or fonts are copied. The interface face stays the system sans; the LOADOUT wordmark in the top bar is Jersey 10, as everywhere else.

## Layout

- **Frame.** The page is the canvas (`--background`). The top bar is part of it: same colour, no rule, still one 57px row above 760px, so every sticky offset (57, 72, 80px) holds.
- **Sidebar (owner).** A sheet floating on the canvas: 248px wide (56px as icons), 10px from the frame's left and bottom edge, radius 18 (panel), a hairline ring and a long soft drop (`--shadow-chrome`), its own scroll with no visible scrollbar. Rows are 36px with 8px inside the sheet, so their radius is 18 - 8 = 10 (concentric). Rows keep 4px between them (highlights never touch). Group headings read as section labels (callout size, faint). The current row is a pill (`--surface-active`) with a hairline, full-ink words and the icon in the accent, plus `aria-current`. Counts are faint numerals; in icon mode a count becomes a small badge in the primary fill.
- **Drawer.** The same sheet, floating 10px from three edges, with the overlay shadow.
- **Page.** Orchard's page frame: 24px above, 32px each side (16px at 760px and below), 64px below, at most 1344px wide (+ padding), centred in what the sidebar leaves. The single review desk opts out of the width cap (`.rv-page-full`) because the evidence column needs the room. Its queue bar is a canvas-coloured bar pinned to the bottom edge, edge to edge across the page padding, with a hairline above.
- **Page head.** Optional eyebrow (callout, muted), the title (24px, semibold, the one semibold thing on the page), a description (15px, muted, at most 65 characters wide), the page's actions on the right, centred on the title block. 24px below it the first group starts; groups on a page are 24px apart.
- **Cards.** A sheet (`--surface`), radius 14, 16px padding, no border: the ring and the drop are one shadow (`--shadow-raised`). A card's title is 15px medium, 12px above its content. In a flush card a list or table starts with a rule; a capsule (tabs) sits 12px inside the card. A tray inside a card is sunken with an inset hairline and radius 10. An interactive card deepens its drop on hover and presses to 0.99.
- **Lists and tables.** Rules are 1px hairlines inset to the rows' padding (16px), never touching the card's edge. Table heads have no fill: 12px medium muted words over a rule. Rows are at least 44px; a hovered row fills with rounded ends. A link that is a whole cell keeps the ink and takes the accent on hover.
- **Tabs.** Orchard's capsule: a sunken pill track, the current tab a raised pill with full-ink words (`aria-selected` or `aria-current`). The segmented control is the same idea in the control radius.
- **Review desk.** No sidebar on the desk at any width: the menu button opens the drawer. The title comes first, with one line under it of the status badges, the builder, when it was submitted, the hours logged, the Hackatime projects and the ship number. The evidence is one sheet: image, description, links, eligibility and builder details, checks and notes, each a part split by an inset rule; the long ones open and close, and a callout is a tinted band across the sheet. The review panel is one sheet with its capsule tabs pinned to its top, the cards inside it flattened into sections, "How this pass works" a small accent link, and the keyboard hints a quiet row under the verdict buttons, each shortcut kept whole. Prev and Next are two floating buttons in the bottom corners with no bar behind them. Every text box has an expand button in its top right corner that opens the same text in a large modal; typing there writes straight back to the box.

## Tokens

All in `reviewer-dash/app/_ui/tokens.css`; the old names are kept and remapped, so nothing breaks.

| Role | Dark | Light | Source |
| --- | --- | --- | --- |
| Frame `--background` | `#222627` | `#DDD3BF` | homepage canvas |
| Sheet `--surface` | `#2C3132` | `#FBF3E4` | plate, paper |
| Selected `--surface-active` | `#3A4042` | `#E9DFC9` | Field Zine field, page top |
| Sunken `--sunken` | `#262A2B` | `#EEE5D5` | Field Zine page top, sunk paper |
| Hover `--surface-hover` | sheet + 5% ink | sheet + 5% ink | mixed |
| Text `--fg` | `#E9EBE7` | `#1A1714` | homepage text |
| Muted `--fg-muted` | `#B4BBB8` | `#463F34` | Docs dim, homepage muted |
| Faint `--fg-faint` | `#A7AEAB` | `#5C5446` | homepage muted; light derived for 4.5:1 on the selected fill |
| Control edge `--control-border` | `#868E8B` | `#6B6354` | dark derived for 3:1 on the selected fill; Field Zine field edge |
| Accent `--accent` (links, focus) | `#5E9EF4` | `#8A3413` | Field Zine link |
| Accent mark `--accent-mark` (icons, bars) | `#5E9EF4` | `#C4491F` | rust, 3:1 for marks |
| Primary button | `#5E9EF4`, `#16191A` words | `#E3C26B`, ink words, 1px ink edge | LOADOUT primary buttons |
| Status ok, warn, error | `#9FD8A8`, `#E3B341`, `#FF9B8A` | `#285030`, `#664200`, `#8A1F1F` | Field Zine |
| Status info, idle | `#5E9EF4` lifted 30% toward the text, `#6FC2BB` | `#1B4F96`, `#1D5C4F` | track colours |
| Charts 1 to 4 | blue, green, rust, yellow (dark track values) | the light track values | Field Zine track colours |

Radius: panel 18, card 14, control 10, tile 8, badge 6, pill; times `--corner-scale` (1.25 with `corner-shape: superellipse(1.4)`, 1 elsewhere). Type roles (`--t-*`): title 1 24, title 2 20, title 3 17, headline 15, body 14, callout 13, caption 12, each scaled by the reading size. Space: the 4px grid. Shadows: `--shadow-raised` (ring + drop), `--shadow-lifted`, `--shadow-floating`, `--shadow-overlay`, `--shadow-chrome`, `--shadow-control`, `--shadow-thumb`.

Charts with up to five series (Program stats, Budget, Ore log) use the `--series-*` tokens: blue, orange, green, gold and violet. LOADOUT's palette has no five hues that stay apart in a chart, so the check allows these values on `--series-*` tokens only.

`bun run staff-palette` (replaces `staff-mono`) fails when a stylesheet writes a hued colour outside `tokens.css`, or when `tokens.css` writes one that is not in LOADOUT's palette (the two derived values above are listed in the script).

## Components

- **Buttons.** 32px (28 small, 40 large), radius 10. Primary: the accent fill with the lit top edge and a small drop. Secondary (`outline`, `cream`, `secondary`): a 7% ink tint, no edge. Ghost: muted words, a tint on hover. Danger: the error colour as a tint with semibold words, filling on hover. Disabled: the whole control at 45% and `not-allowed`. Loading: `aria-busy` with a turning ring. Pressed: scale 0.96.
- **Badges.** Pills 22px, radius 6: the status colour as words on a tint of itself, with the status shape in front (disc done, half disc in progress, ring queued, dashed ring not connected, diamond problem). Danger words are semibold. Counts are neutral; a zero count is an outlined faint numeral.
- **Figures.** Orchard's metric: a muted label, the value 24px semibold tabular in the interface face; a status figure gets its shape in the status colour beside the ink value.
- **Callouts.** A tint of the status colour on the sheet with a ring of it; the icon takes the colour; danger has a heavier ring.
- **Inputs.** 32px, radius 10, sunken fill, a 3:1 edge that warms on hover and turns the accent on focus; an invalid field has a heavy error edge and words that say what is wrong.
- **Checkbox and switch.** Checked takes the primary fill.
- **Empty state.** Words, one action, and the icon on an accent tint.
- **Floating chrome** (menus, the palette, the info panel, dialogs): glass only here, with the floating or overlay shadow.
- **Focus.** A 2px accent ring with a 2px gap; inside scrollers it sits inside (-2px).

## States

Rest, hover, pressed (0.96; rows 0.98; cards 0.99), focus-visible, disabled, loading (`aria-busy`), empty (`hc-empty`), error (danger callout, error badge, `.hc-problem`). Status always has a word and a shape as well as its colour.

## Responsive

Above 1024px the owner's sidebar is docked (not on a single review below 1280px). Below 1024px the sidebar is the floating drawer. At 760px and below the page padding drops to 16px and the existing 44px target rules for the top bar and rail stay. Tables that stack (`.stk`, `.rq`) drop the row height, rules and hover rounding on phones.

## Accessibility

Contrast (both themes, on canvas, sheet, sunken, hover and selected): text 8.8:1 or more, muted 5.3:1 or more, faint 4.6:1 or more, status words 4.8:1 or more on their own tints on a sheet, control edges and focus 3:1 or more, primary button words 6.4:1 (dark) and 10.4:1 (light). Skip link, `aria-current`, `aria-expanded`, the rail's keyboard model, reduced motion and reading size are unchanged.

## Acceptance

1. `bun run staff-palette` passes.
2. `e2e/staff-palette.spec.ts` (replaces `staff-monochrome.spec.ts`): on the home, fulfilment, builders and settings pages, in light and dark, the frame and the sidebar paint LOADOUT's canvas and sheet colours and axe finds no colour-contrast violation.
3. The existing reviewer, role, fulfilment and operations specs still pass.
4. `bun run lint`, `bun run typecheck`, `bun run design-debt` no worse than `origin/main`.
