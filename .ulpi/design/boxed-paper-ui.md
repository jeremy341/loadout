# Participant workbench paper sheets

Followed the same day by [the zine theme](zine-theme.md), which lets page layout change as well. The theme is written down in [ui-theme.md](../../docs/design/system/ui-theme.md).

Owner decision, 3 December 2026. Preserve the participant's existing page order, copy, navigation, controls and responsive layout. Match the sponsor zine's cream stock on a darker gridded page. A repeating hand-cut silhouette and short offset shadow distinguish adjacent sections. Dark mode uses lighter graphite sheets. Box headings use the existing pixel face in theme-aware rust, with semantic ink for warning and error states.

## How to apply to a page

Use Panel for a named section, retaining its heading level and accessible label. For a card that is already a semantic link or section, add `.pf-paper` to that element, remove its old fill, border and clipping, and provide its own padding. Inset pictures at least eight pixels. Group content by task. Give nested rows a flat `--pf-paper-sunk` tint or alternating fills. Keep tabs as text links, controls crisp and status text explicit. Leave fixed overlays and sticky bars outside filtered sheets. A native modal dialog stays in the browser's top layer.

Tokens for stock, inset stock, heading ink and shadow are `--pf-paper`, `--pf-paper-sunk`, `--pf-paper-title` and `--pf-paper-shadow`. The four edge tiles and alternating phase belong to the primitive.

## Flows and acceptance

Projects retains the empty, filtered, paged and populated views. Open a card to reach its existing overview, journal, ship, toolbelt and settings actions. Track switching and level details retain their keyboard interactions. Preserve reading order, visible focus, live feedback and all display preferences. The static edge needs no motion. Strong contrast and forced colors use a solid edge. Check both themes, 320px reflow, doubled reading size, nested sheets and the navigation drawer. Keep the reviewer host's styling separate.
