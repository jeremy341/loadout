# Field Zine: the participant platform theme

**Status:** current theme for the signed-in participant platform (3 December 2026, owner request). The homepage, the public Docs and the reviewer host keep their own rules in [the design system](design-system.md). Where the two disagree about the participant platform, this file wins.

**Source of truth.** When this file and the code disagree, fix both in the same change. All paths are under `apps/landing/`:

| File | Owns |
| --- | --- |
| `styles/platform/tokens.css` | Scales, paper colours, page colours, theme overrides |
| `styles/platform/paper.css` | The wavy-edged sheet |
| `styles/platform/base.css` | The page layer, focus ring, pixel face roles |
| `styles/platform/zine.css` | Type and ornament classes (`pf-z-*`) |
| `app/_components/platform/platform.css` | The base `--pf-*` colours |
| `components/ui/`, `components/shell/` | Page header, panel, empty state, tabs, the rail and phone bars |
| `app/_components/platform/shell.css` | Rail, phone top and bottom bars, More sheet, where the page starts |
| `app/_components/platform/CoverArt.tsx`, `cover-art.css`, `TrackIcon.tsx` | Project placeholder cover and the track drawings |

**Where it applies:** the shell (`.pf-workbench`), the focus frame (`.pf-focus`) and sign-in (`.pf-signin`). Docs opened inside the shell use the same page layer, with the same rail holding the guide list (`app/docs/docs-embedded.css`) and one paper sheet per article section. The Docs text is IBM Plex Mono, with the pixel face for headings, as on the rest of the platform.

## Principles

1. **Paper, not lines.** A group of content is a cream sheet with a hand-cut edge. Sheets and space separate things, not divider rules.
2. **One headline voice.** Pixel type for titles and sheet headings. IBM Plex Mono for everything people read.
3. **Blunt figures.** A number that matters is big, in Jersey 10, with a short label under it.
4. **Rust points, ink says.** Rust marks headings, accents and key figures. Body text is ink.
5. **A tool first.** The zine is a poster. This is used every day, so ornament is rare and nothing decorative moves, with one owner exception: the dark theme's pointer lamp (30 Dec 2026, see [Page background](#page-background)).

## Colour

Light is the zine. Dark is the same layout in graphite. Pages read tokens only; do not write a colour into a page stylesheet.

### Surfaces

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--pf-page-top`, `-mid`, `-end` | `#E9DFC9`, `#DDD3BF`, `#CFC4AC` | `#212526`, `#1C2021`, `#15191A` | Page shade, top to bottom (165 degrees, middle at 55%) |
| `--pf-page-glow` | gold `#E3C26B` at 38% | the same gold at 7% | One soft glow near the middle |
| `--pf-page-line` | ink at 5.5% | text at 4.5% | The 24px grid |
| `--pf-bg` | `#E9DFC9` | `#222627` | Flat ground under the page layer |
| `--pf-paper` | `#FBF3E4` | `#303536` | Sheets and the sidebar |
| `--pf-paper-sunk` | `#EEE5D5` | `#282D2E` | Sheet inside a sheet, zebra rows |
| `--pf-panel` | `#F3E9D4` | `#2C3132` | Top bar controls and small boxes |
| `--pf-field` | `#FBFAF5` | `#3A4042` | Inputs |
| `--pf-sticker-edge` | `#FBF3E4` | `#FBF3E4` | Cut-out edge of a product photo |

### Text and signals, with measured contrast

Ratios are on a sheet, a sunk sheet and the weakest spot of the page (light: the darkest corner, `#CFC4AC`; dark: the middle of the glow). Text needs 4.5:1, large text and graphics 3:1.

Light:

| Token | Value | Sheet | Sunk | Page | Use |
| --- | --- | --- | --- | --- | --- |
| `--pf-fg` | `#1A1714` | 16.18 | 14.28 | 10.32 | Text |
| `--pf-mut` | `#463F34` | 9.42 | 8.31 | 6.01 | Labels, metadata |
| `--pf-paper-title`, `--pf-link` | `#8A3413` | 7.38 | 6.51 | 4.70 | Sheet headings, accent, links, focus ring |
| `--pf-figure` | `#C4491F` | 4.41 | 3.89 | 2.81 | **Large figures on a sheet only** |
| `--pf-err` | `#8A1F1F` | 8.29 | 7.32 | 5.29 | Errors |
| `--pf-ok` | `#285030` | 8.35 | 7.37 | 5.33 | Success |
| `--pf-warn` | `#664200` | 8.12 | 7.17 | 5.18 | Warnings |
| `--pf-field-bd` | `#6B6354` | 5.38 | 4.75 | 3.43 | Input borders |

Dark:

| Token | Value | Sheet | Sunk | Page | Use |
| --- | --- | --- | --- | --- | --- |
| `--pf-fg` | `#E9EBE7` | 10.37 | 11.63 | 10.93 | Text |
| `--pf-mut` | `#A7AEAB` | 5.50 | 6.17 | 5.80 | Labels, metadata |
| `--pf-paper-title`, `--pf-figure` | `#F1AE89` | 6.61 | 7.41 | 6.97 | Sheet headings, accent, figures |
| `--pf-link` | `#5E9EF4` | 4.55 | 5.10 | 4.79 | Links, focus ring |
| `--pf-err` | `#FF9B8A` | 6.11 | 6.85 | 6.44 | Errors |
| `--pf-ok` | `#9FD8A8` | 7.62 | 8.55 | 8.03 | Success |
| `--pf-warn` | `#E3B341` | 6.39 | 7.17 | 6.74 | Warnings |

Primary button colours stay ink on yellow `#E3C26B` (10.36) in light, `#16191A` on blue `#5E9EF4` (6.46) in dark. Yellow is never text on paper.

### Tracks

`--tk-<track>` is the fill (swatches, level bars, covers); `--tk-<track>-ink` is the text colour. Put `data-track` on the element and read `--tk` and `--tk-ink`.

| Track | Colour | Light fill / ink | Ink on sheet | Dark fill / ink |
| --- | --- | --- | --- | --- |
| Tools | blue | `#2B68BA` / `#1B4F96` | 7.31 | `#5E9EF4` / `#5E9EF4` |
| Systems | green | `#287262` / `#1D5C4F` | 7.06 | `#5FB8A8` / `#5FB8A8` |
| Compute | rust | `#C4491F` / `#8A3413` | 7.38 | `#E58A63` / `#F1AE89` |
| Hardware | olive | `#7F5F0C` / `#5E450C` | 8.16 | `#E3C26B` / `#E3C26B` |

Keep fills on sheets. The track name is always written out; colour is never the only signal.

## Type

| Role | Face | Size | Weight | Class or token |
| --- | --- | --- | --- | --- |
| Page title | Pixelify Sans | 34px, 44px from 700px | 700 | `pf-z-title` (PageHeader sets it) |
| Long page title (over 40 characters) | Pixelify Sans | 28px, 34px from 700px | 700 | `data-long` on the title |
| Sheet heading | Pixelify Sans | 18px, rust | 700 | `pf-z-heading` (Panel sets it) |
| Buttons, tabs, sidebar links | Pixelify Sans | 16px | component | `--pf-font-display` |
| Big figure | Jersey 10 | 52px (36px with `data-size="md"`) | 400 | `pf-z-figure` |
| Body | IBM Plex Mono | 15px | 400 | `--pf-text-body`, `--pf-font-ui` |
| Data (ids, dates, rows) | IBM Plex Mono | 14 or 16px | 400, 600 | `--pf-font-mono` |
| Figure label | IBM Plex Mono | 14px, muted | 400 | `pf-z-label` |
| Small print | IBM Plex Mono | 12px, muted | 400 | `pf-z-note` |

- Steps: `--pf-text-12`, `-14`, `-16`, `-18`, `-22`, `-28`, `-36`. 12px is the floor.
- **Body text is 15px** (owner, 5 December 2026): `--pf-text-body`, set on the shell, the focus frame and sign-in in `styles/platform/base.css`. Docs, including Docs opened inside the shell, keep 16px. Buttons, tabs, sidebar links and form controls stay at 16px (`--pf-text-16`); a field under 16px makes iOS zoom in on focus. Page styles for reading copy use `--pf-text-body`, not `--pf-text-16`.
- Every size follows the reading-size setting. Titles and figures are also capped by viewport width so they fit a 320px screen at 200%.
- Do not set `font-size` on `pf-z-title` or `pf-z-figure` in a page stylesheet: that removes the cap. Use `data-size="md"` for a smaller figure.
- **No handwriting face.** Owner decision, 5 December 2026: `augiepixel` and Shantell Sans were withdrawn after review. No handwriting face on the platform or the Docs. Titles keep Pixelify Sans.
- Sentence case. No letter-spaced capitals, except 12px table column headers.
- A title may end in a rust phrase (`accent`). One per page, and only when it says something. Most titles are plain ink.

## Spacing and shape

- 4px base: `--pf-space-1` to `-8` is 4, 8, 12, 16, 24, 32, 48, 64.
- Inside a sheet: 16px top, 24px sides and bottom. Between sheets: 24px. Stat rows and steps: 16px.
- Square corners. 2px radius on inputs only.
- Borders: 1px at rest, 2px for emphasis. Controls keep their 1px outline.
- Widths: `--pf-wide` 1080px for the page, `--pf-narrow` 760px for reading and forms.
- Targets: 44px, or 52px with Larger controls.

## Boxes

- A plate (`pf-plate`, and every `Panel`) is the default box: flat fill, 1px edge, square. A box that opens something adds `pf-plate-open` for the hard shadow.
- An empty place is a slot (`pf-slot`, and every `EmptyState`): dashed until something fills it.
- Ink fill marks what is selected: the current page, tab, filter or step.
- One filled button per screen.

## Paper sheets

- The torn sheet (`pf-paper`) is for project cards and for the one thing a screen is about, not for every box. Add `pf-z-sheet` for the standard inner space and the 24px gap below.
- The sheet draws its own fill, edge and one soft shadow. Remove old borders, fills and clipping from the same element.
- A sheet inside a sheet becomes a flat tint with no edge or shadow. Do not go three deep.
- Controls, tabs, sticky bars and fixed overlays are not sheets. A dialog is one: the platform modal has the sheet's wavy edges and shadow, a pixel rust title and no rules inside (owner, 3 December 2026).
- Inset pictures at least 8px from the edge.
- Strong contrast and forced colours replace the wavy edge with a plain 1px border.

## Page recipes

Start every page with the title block, then pick what the content needs. Keep one filled button per screen.

**The rail** (from 900px, `--pf-side-w` 232px): flat `--pf-paper`, one 1px right edge, no torn sheet, filter or shadow. Three labelled groups, a 16px sprite per link, and an ink fill (`--pf-fg` with `--pf-paper` text) on the current one. Below 900px the same ink fill marks the current place in the bottom bar.

**Where the page starts.** No empty band above the page (owner, 3 December 2026). Nothing floats over the page, so titles reserve no room.

| Width | Start of the page |
| --- | --- |
| From 900px | 32px from the top, beside the rail |
| Below 900px | 16px under the top bar; the bottom bar's height (`--pf-tabbar-h`) stays free at the end |

- **Do not open a page with a full-width block.** A title or a back link comes first.
- A bar that sticks to the bottom of a shell page on a phone sits at `bottom: var(--pf-tabbar-h)`, above the bottom bar.

**Projects.** No search, filters or tabs (owner decision, 3 December 2026): the page is the title, the stat row and the grid of projects. No "Now" status line (owner decision, 3 December 2026).

**Title block.** `PageHeader`: title, one lead line (about 90 characters), then at most one primary action. A `<strong>` in the lead turns rust. Section tabs go directly under it (see Tabs).

```tsx
<PageHeader title="Ledger" lead="Every Ore you have earned or spent, newest first." />
```

**Tabs.** Two kinds, both from `Tabs` and `SegmentedControl` in `components/ui/Tabs.tsx`:

- **Sections** (`Tabs`, `data-kind="tabs"`) are paper index tabs on a 2px baseline rail across the content width. The open tab is a cream tab (`--pf-paper`) with a 3px rust top edge (`--pf-paper-title`). It sits on the rail and covers it, so it reads as part of the sheet below. The other tabs are plain words in `--pf-mut` with a light hover fill. Labels use the pixel face at 16px.
- **Filters and sort** (`SegmentedControl`, `data-kind="segmented"`) are quiet 16px pixel labels, with no frame or rail around each option. The chosen label is bold on paper with a 3px rust inset lower edge; hover underlines the words. Choices wrap, including on phones. Form choices (`ui-choice`) are separate and keep their outlined targets, and fill the chosen one with ink.
- **Phones.** A section row stays on one line and scrolls sideways inside its strip, never the page, with no wrapping. The bar itself is hidden (a visible bar would push the rail below the open tab); swipe, the wheel and focus still scroll it, and a cut-off last tab shows there is more. The open tab is brought into view on load, and a tab that takes focus is brought fully into the strip. The strip keeps 8px around it so the focus ring is never clipped.
- **Counts.** A count goes after the label as a small mono figure in muted ink (`count` on the item, rendered as `.ui-tab-count`). No pipe or divider. There is a real space before it, so the text and the accessible name read "Saved 3", never "Saved3".
- **Limits.** 44px targets (52px with Larger controls). Forced colours: the open section tab gets a Highlight top edge, the rail becomes CanvasText; selected filter choices get a Highlight underline without replacing the shared focus ring. Section tabs have a 120ms colour fade, removed by reduced motion; filter choices switch immediately.
- Only the shell (`.pf-workbench`, `.pf-focus`) gets these rules. The reviewer site keeps its own tabs.

**Page rows.** Participant pages use a title block, section tabs, filter rows and content. The rows sit in `pf-rows` (`app/_components/platform/filter-rows.css`), with one 24px gap between unrelated rows. Consecutive `FilterGroup` rows sit closer together without a panel, rule or boxed choices. A muted label ("Track", "Sort", "Show") shares a wrapping row with the choices, not a fixed column; it is not a heading. A single direct filter link, or the sole link in a plain nav inside the group, gets a squared two-position toggle drawing with no outer frame: left and muted when off, right on a state-coloured track when `aria-current="page"` or `"true"`. It stays a link, with its accessible name and address unchanged. `.pf-filter-toggle` exposes the same drawing outside a group.

**Shop controls.** One GET toolbar holds search, its submit button, a native sort select and Affordable only. All four data-derived level discounts sit in a compact text list, followed by category paper tabs directly above the products. The toolbar wraps on phones; only the category strip scrolls sideways. Cards keep the full item name, all track labels and a mono price with a visible Ore unit.

**Docs article.** One paper sheet per H2 section (`.doc-sheet` in `app/docs.css`). Code blocks stay dark in both themes, for contrast on paper (`.doc-content pre`). The Docs search is a quiet boxed field with the word Search inside it (owner decision, 5 December 2026).

**Find line.** `FindLine` is the one search row (Explore, Shop, Expeditions; owner, 5 December 2026): a labelled 16px box, a quiet paper Search button (never the filled one), then any extra controls on the same line, an underlined "Saved N" link with a pixel star, and the result count below. It is a GET form with `role="search"`, so Enter works without script. It wraps on phones and never scrolls sideways.

**Sort.** `PaperSelect`: the native select in a square paper box, with a Pixelify label beside it, a cut-paper arrow and the shared focus ring. No custom listbox.

**Buttons.** Six kinds. `tag` is a small torn slip with an arrow, for a link that goes on to more ("All news"): faint at rest, stuck on whole under the pointer or focus, never filled at rest. Primary, secondary and danger are square boxes with one hard offset shadow (4px for primary, 2px for the others). `text` is an underlined action with no box, in link ink. `ghost` is plain words that underline on hover, for toolbars and arrows. `ToggleButton` is a bare glyph that stays on or off: `aria-pressed`, a second glyph and a rust bar under it. With a mouse, a boxed button lifts 1px on hover and its shadow grows by 1px. Hover also underlines the label; secondary, ghost and the toggle gain a field fill, and danger gains its error fill. Pressing sinks: a boxed button loses its shadow and moves into the offset, a quiet one moves down 1px (80ms press, 120ms release). Reduced or paused motion removes movement. Disabled controls are opaque with a dashed outline; busy controls use a double outline and their loading label. Contrast modes remove the shadow. The shared focus ring stays outside the control.

**Stat row.** Two to four real figures, one sheet each. No figure, no row.

```html
<ul class="pf-z-stats">
  <li class="pf-z-stat pf-paper"><p class="pf-z-figure">…</p><p class="pf-z-label">Approved hours</p></li>
</ul>
```

**Two columns.** `pf-z-split`; add `data-ratio="wide-start"` for two thirds and one third. One column below 900px. The reading order is the source order.

**List.** One sheet holding `ul.pf-z-list`. Rows alternate a flat tint; no rules between them. A list of whole objects (projects, items) is a grid of sheets.

**Table.** `table.pf-z-table` on a sheet: 2px rule under the header, zebra rows. `data-num` right-aligns a number column; `data-mark` on a row sets it rust and bold (say why in text too). A wide table scrolls inside its sheet or stacks on phones.

**Steps.** For a real sequence only.

```html
<ol class="pf-z-steps">
  <li class="pf-paper"><span class="pf-z-step" aria-hidden="true">1</span><div><h3 class="pf-z-heading">…</h3><p>…</p></div></li>
</ol>
```

**Empty state.** `EmptyState`: one sheet, one plain sentence, at most one action. `icon="wrench"` adds a sprite.

**Form.** One sheet, one column (`pf-z-form`), labels above, hints under the label, errors under the field, one primary button at the end. Use the `components/ui` fields.

**Requirements or done list.** `ul.pf-z-checks`, each item starting with the `check.png` or `cross.png` sprite (`pf-z-icon`) and words that carry the meaning on their own.

## Ornaments

| Ornament | Use it | Do not use it |
| --- | --- | --- |
| Pixel sprite (`pf-z-icon`) | To name a thing: a track, a feature card, an empty state | In navigation, buttons, table rows or beside every heading |
| Ore gem | Beside Ore amounts | As decoration: it means money |
| Step badge (`pf-z-step`) | Numbered steps and stages | As a counter or a bullet |
| Ticks and crosses | Requirements met or not | As list bullets |
| Product sticker (`pf-z-sticker`) | One or two cut-out photos on an item or feature sheet | In grids, tables, or on photos with a background |

- Sprites are 32px, or 64px with `data-size="lg"`, and render pixelated. They turn blue in dark mode.
- Decoration gets `alt=""` and the class `pf-z-ornament`, so Hide extra markings removes it.
- Never on top of text, and never a floating scatter.

## Track drawings

The owner's four zine drawings are `public/loadout/sprites/track-{tools,systems,compute,hardware}.png` (32px files, 16px art doubled). `TrackIcon` shows them at 32px, or 64px with `large`, next to the written track name. The same four are the sticker on a project cover. Do not redraw or swap them for another icon.

## Project without a picture

`ProjectCover` shows `CoverArt` when a project has no uploaded cover: the project's initial in its track colour, the small track drawing and five cells filled by stage. The notebook layers below are superseded where they differ from `cover-art.css`.

| Layer | Rule |
| --- | --- |
| Paper | 13% track fill mixed into the sheet colour, with 16px squares in the track colour at 22% |
| Sticker | The track drawing, die-cut with the sticker edge and the sheet shadow, up to 96px, smaller on a short cover |
| Tilt and place | Worked out from the title and first letter: tilt from -9 to 9 degrees, centre 52% to 68% across. A project keeps its picture; neighbours differ |
| Letter | The project's first letter in Jersey 10, bottom left, up to 64px; left out when the cover is under 80px high |
| Ruler | Along the bottom edge: a tick every 8px, a taller one every 40px |

- It is decoration (`aria-hidden`): the title and track are always written beside it.
- A project with no known track gets the paper and letter in muted ink, with no sticker.
- Hide extra markings removes the ruler. Forced colours removes the whole drawing.
- In dark mode the drawing turns blue like other sprites and its edge takes the sunk paper colour.
- An uploaded cover replaces all of it.

## Page background

One fixed layer behind the shell: the shade, the glow and the 24px grid, with the shared film grain above everything. This is the one allowed gradient and glow on the platform; sheets, buttons and text stay flat. Do not add a second background to a page.

Two owner-approved additions (30 Dec 2026), both in `styles/platform/lamp.css` and both behind or above the whole frame, never on one page only:

- A fixed shade that darkens the edges (`--pf-rim-mid`, `--pf-rim-edge`). It sits behind the sheets; the light theme gets a faint one.
- In the dark theme, a warm light of 300px radius that follows a fine pointer, brightens the grid near it and replaces the fixed glow while it shows. It uses color-dodge so text contrast does not drop. It is off for touch, reduced motion, either contrast setting, forced colours, print and the light theme.

## Motion

- Sheets do not lift or animate in. The **boil** shifts only the original fine 4px edge masks on hover: the registered non-inherited length `--pf-edge-run` steps through 0px, 61px, 134px, 27px and back to 0px at 0%, 25%, 50%, 75% and 100%, using `.56s steps(1, end) 1`. Each of the four edge positions adds this to `--pf-paper-phase`; the centre mask, original clip and soft shadow stay unchanged. Neither the sheet nor its text transforms. It runs only on hover-capable devices with no reduced motion, no increased contrast and no forced colours, and stops with `data-motion-paused`, `data-strong-contrast` or `data-system-contrast` set to `"true"`. Nested sheets never boil (`styles/platform/paper.css`). Owner, 3 December 2026.
- Feedback only: `--pf-dur-fast` 120ms, `--pf-dur` 180ms, `--pf-ease`. Only transform and opacity, except the colour fade on section tabs and the boil's discrete edge phase.
- Reduced motion stops it all.

## Accessibility

- One focus ring: 2px, 3px off the edge. Never removed.
- Hide background grid: grid off, shade stays. Strong contrast and forced colours: no page layer, plain borders on sheets.
- Colour-vision and strong-contrast choices make sheet headings and figures follow the link colour.
- Phantom Sans replaces every face, including the text wordmark.
- Check each page at 320px with 200% reading size: no sideways scroll, no clipped title.
- Headings keep their level; a class sets the look, not the outline.

## Do and do not

| Do | Do not |
| --- | --- |
| Put related things on one sheet | Draw divider lines between sections |
| Keep rust for headings, accents, key figures | Set paragraphs in rust |
| Use `pf-z-figure` for a real number | Invent a figure to fill a stat row |
| Keep `--pf-figure` on sheets and large | Use the bright rust for small text or on the page |
| Reuse the classes below | Restate their sizes or colours in a page file |
| Leave empty space | Fill it with sprites |

## Class reference

Existing names are a contract between pages: refine values, never rename or remove.

| Class or attribute | What it is |
| --- | --- |
| `pf-paper` | Wavy-edged sheet |
| `pf-z-sheet` | Standard inner space for a sheet without Panel |
| `pf-z-title`, `pf-z-accent` | Page title and its rust phrase |
| `pf-z-heading` | Sheet heading |
| `pf-z-track` | Track ink, inside or on a `data-track` element |
| `pf-z-stats`, `pf-z-stat`, `pf-z-figure`, `pf-z-label` | Stat row |
| `pf-z-split` (`data-ratio="wide-start"`) | Two columns |
| `pf-z-list` | Zebra list |
| `pf-z-table` (`data-num`, `data-mark`) | Zebra table |
| `pf-z-steps`, `pf-z-step` | Steps and their ink badge |
| `pf-z-checks` | Tick and cross list |
| `pf-z-form` | Form column |
| `pf-z-icon` (`data-size="lg"`), `pf-z-ornament` | Sprite; removable decoration |
| `pf-z-sticker` | Cut-out product photo |
| `pf-z-note` | Small print |
| `pf-cover-art`, `pf-cover-sticker`, `pf-cover-mark` | Parts of the cover placeholder; use `ProjectCover`, not these directly |

| Component | Props that matter |
| --- | --- |
| `PageHeader` | `title`, `accent`, `lead`, `stats`, `action` |
| `Panel` | `title`, `action`, `tone`, `as` |
| `EmptyState` | `title`, `icon`, `action` |
| `Button`, `ToggleButton` | `variant` (`primary`, `secondary`, `text`, `ghost`, `danger`, `tag`); the toggle takes `label`, `pressed`, `icon`, `pressedIcon`. See Buttons above |
| `FindLine` | `label`, `action`, `value` with `onValueChange` or `defaultValue`, `count`, `saved`, `children`. See Find line above |
| `PaperSelect` | `label`, `hideLabel`, then the native select's own props |
| `Tabs`, `SegmentedControl` | Sections (`Tabs`) are paper index tabs on a rail; filters and sort (`SegmentedControl`) are unframed, wrapping paper labels with a rust selection edge. Items take `key`, `label`, `href` (links) and an optional `count`. See Tabs above |

The reasons are the owner decisions of 3 December 2026, recorded in the sections above (Paper sheets, Page recipes).
