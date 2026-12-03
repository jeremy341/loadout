# Participant page rows (scoped brief)

Status: implemented on `feat/workbench-ui-pass`, uncommitted. Scope: the participant platform outside Community. Community pages and components belong to another change, and `components/ui/Tabs.tsx` and `tabs.css` belong to the tab restyle; neither is touched here.

## Design read

A tool used every day. The page should read in one order everywhere, and a reader should be able to tell a section (where you are) from a filter (what you are narrowing) without reading the words twice.

## Direction (Field Zine, participant platform)

Follows `docs/design/system/ui-theme.md`. No new colours, fonts or breakpoints. The one structural idea: an order, not a new look.

## The order

1. Title block (`PageHeader`): title, lead, optional one action.
2. Section tabs (`Tabs`, link mode): where you are. Orders uses them too, because Orders and Wishlist are sections.
3. Filter rows (`FilterGroup`): what you narrow by. Explore: Track, Show. Ideas: Status, Sort. Shop: Category, Sort, Show.
4. Content.

Spacing: one 24px gap between rows (`pf-rows`), no margins on the rows. Measured with `getBoundingClientRect` at 1440 and 390, light and dark: title to tabs, tabs to the next row, and row to row all 24px.

## Decisions

- Section navigation is `Tabs`. Filters and sorts are `SegmentedControl`. Both render the same link markup, so accessible names and `aria-current` are unchanged; the component choice tells the tab restyle which is which.
- Labels are muted 14px words, not headings, so headings and outlines do not change. Accessible names of the controls are unchanged ("Filter by status", "Sort ideas", "Filter by track", "Filter by tag", "Orders and wishlist").
- Ideas: search stays on top; Status and Sort are two labelled rows, not one run of six choices.
- Explore: Saved moves to its own "Show" row, so the track row holds only tracks.
- Shop: the sort links move from the list header up beside the filters; "Affordable only" is its own "Show" row. No section strip is invented.
- Orders: counts read as a figure after the label ("Orders 3"), no divider.
- Settings and project tabs: the grid gaps and extra margins are removed, so they match block pages.
- Phone: each section tab strip stays on one line and scrolls inside itself. Filter choices wrap beside their label, so none is hidden off screen. Breakpoints used are the existing 639px.
- Project page: its order (overview sheets above the tabs) is kept; only the spacing above the "Project sections" heading changed.

## States covered

Empty results (Ideas, Explore), a filtered list, Shop with a tag and sort, Orders and Wishlist, every Settings tab, Profile tabs, project tabs. Light and dark. The phone scroll rows are reachable by touch and keyboard (native overflow, tabs keep their focus ring).

## Accessibility

- Labels are text in the reading order; they are not hidden.
- Focus rings are unchanged (global rule); phone strips add 4px padding so the outline is not clipped.
- Reduced motion: nothing animates.

## Checks

- `bun run typecheck`: pass.
- `bun run lint`: 0 errors; 7 warnings, all in files this change does not touch.
- `bun run design-debt`: pass.
- Visual: screenshots of every page above, light and dark, 1440 and 390, read by eye; overflow measured (no page-level horizontal scroll).

## Not checked here

Playwright specs were not run (owner's instruction). Selectors were checked by reading the specs and grepping the e2e folder.

## Skills

Required skill pass loaded: frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations, svg-design, pixel-art-sprites, pixel-art-animator. Applied: the first three (direction, anti-slop rules, spacing). Consulted, nothing to apply: the motion rules (no motion added), svg-design and the two pixel-art skills (no icons, sprites or animation changed).
