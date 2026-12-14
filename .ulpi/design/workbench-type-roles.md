# Workbench stage P0d: type roles for the participant platform

Date: 27 Nov 2026. Binds to `.ulpi/design/DESIGN.md` and `docs/design/system/design-system.md` (Typography and the new Participant platform roles table are updated in the same change). Owner decisions applied: D1 (the locked system may change, docs updated with the code), D3 (IBM Plex Sans is the platform reading face; homepage and Docs stay as they are), D6 (reading text 16px, small-text floor 12px), D10 (Phantom Sans stays optional and still overrides).

Skills loaded for this stage: `frontend-design-ui-ux`, `frontend-design`, `design-taste-frontend`. `emilkowal-animations` was not loaded (no motion changes), and `svg-design`, `pixel-art-sprites` and `Pixel Art Animator` were not used (no SVG, sprite or animation work).

Design read: a quiet field-manual workbench in daily use. Today every word on the platform is a monospace or a pixel face, and the sidebar, buttons, labels and headings all shout in pixel capitals. The bet is three roles with one job each: a calm sans for reading and controls, the mono you already ship for data, and the pixel face kept for stamps. Nothing else changes: palette, borders, square corners and the field-manual identity stay.

Differentiation anchor: the pixel face and the mono carry the brand now because they are rare. A level stamp or an Ore figure still looks like LOADOUT; a button or a form label no longer does the shouting.

## Roles

| Role | Token | Face | Used for |
| --- | --- | --- | --- |
| Reading and controls | `--pf-font-ui` | IBM Plex Sans 400, 500, 600 | Navigation, buttons, forms, body, dialogs, tabs, settings, shop copy, page and section titles, labels |
| Data | `--pf-font-mono` | IBM Plex Mono 400, 600 (already shipped) | Ids, dates and times, Ore and hour figures, counts, ledger rows, repo and URL strings, status metadata, code |
| Display | `--pf-font-display` | Pixelify Sans (patched C) | Level and track stamps, the project plate letters, celebrations |
| Wordmark | `--pf-font-wordmark` | Jersey 10 | The LOADOUT wordmark only (same face as the homepage logo) |

Page titles are in the UI face. No existing platform brief names the pixel face for a page title (the 31 Oct 2026 note in `m1-platform-shell.md` is about the long-retired Overview headline), so none is kept.

Phantom Sans (optional preference) still wins: it sets the legacy `--font-ui`, `--font-pixel`, `--font-display` stacks on `html`, and the three platform tokens read those, so with the preference on every role is Phantom Sans, as before. The reviewer site reuses a few `.pf` rules and overrides the legacy stacks with Geist; the tokens fall back to those stacks when Plex Sans is not loaded there, so the reviewer keeps its look.

## Scales (tokens on `.pf`, scale with the reading-size setting)

- Type: 12, 14, 16, 18, 22, 28, 36 (`--pf-text-12` ... `--pf-text-36`). Each is `calc(Npx * var(--reading-scale, 1))`, so 125/150/200% reading size keeps working and nested elements do not compound.
- 12px is the floor: status pills, table column headers (the one place small caps stay) and chart axis labels. Platform body text is 15px. Labels, metadata and helper text are 14px.
- Spacing: 4, 8, 12, 16, 24, 32, 48 (`--pf-space-1` ... `--pf-space-7`).
- Weights: 400 body, 500 labels and tabs, 600 titles, buttons and current items. No 700 on Plex Sans (not loaded).

## Rules for the sweep

1. Pixel and dot faces leave everyday UI. DotGothic16 is no longer set by any platform stylesheet.
2. Uppercase plus letter-spacing signage is removed. Labels are sentence case. Table column headers (`th`) keep 12px caps with a light 0.04em tracking.
3. Text under 12px is raised to 12px; labels and metadata that were 11 to 13px in the dot face are 14px (pills stay 12px).
4. Big numerals (Ore balances, hours, ranks, counts) move from Jersey 10 to Plex Mono 600 so digits read cleanly.
5. Mono is chosen by what the text is (a figure, date, count, id), not by position.

## States and responsive

- Font loading: `display: swap`, next/font's size-adjusted fallback keeps layout shift small. The face loads only on platform routes (applied on the `.pf` roots), so the homepage and Docs do not preload it.
- 320px: long labels wrap, never clip; no control narrower than its text. 200% reading size: titles and labels scale, nothing overlaps, no horizontal scroll.
- Targets stay 44px (48px and 52px with Larger controls).
- Forced colors, strong contrast and reduced motion are untouched (no colour or motion changes).

## Accessibility

- The shared Accessibility dialog is outside `.pf` and shared with the homepage; it is not changed.
- Contrast: only the face, size and case change; colours are the same tokens, so the contrast pairs checked by axe are unchanged. Plex Sans at 14px/500 is no lighter than the dot face it replaces.
- Sentence-case labels read better to screen readers and dyslexic readers than letter-spaced capitals.

## Acceptance criteria

1. Nav, buttons, forms, body, dialogs, tabs, settings and shop copy compute to IBM Plex Sans on the platform (test: computed `font-family` of the sidebar link, a `.pf-btn`, a form label and the body).
2. No platform stylesheet sets `--font-dot` or `--font-pixel` outside the display allow-list; no raw font stack; `bun run design-debt` signage and font-family counts fall and the baseline is lowered.
3. The homepage and Docs stylesheets (`home.css`, `docs.css`) are unchanged; the computed fonts of the homepage selectors do not change.
4. Phantom Sans on: platform text computes to Phantom Sans. Reading size 200%: text scales and there is no horizontal scroll at 320px.
5. axe is clean at the checked widths and themes; no text under 12px on the platform.
6. Font payload on platform routes is measured before and after from a production build and reported.

## Not covered

The primitives file, the Accessibility dialog's own typography, loading JetBrains Mono and DotGothic16 only where used (the shared dialog, the homepage and Docs still use them, so they stay in the root layout), a person's visual review of every route in both themes.

Revision, 29 Nov 2026: the platform reading face went back to IBM Plex Mono (`--font-ui`) and headings, buttons, tabs and sidebar links are set in the pixel face again, because Plex Sans took too much character out of the platform. IBM Plex Sans is no longer loaded. The sidebar is 248px wide, and Expeditions and Orders are sidebar links of their own again (eight links); the Shop tab row is gone.
