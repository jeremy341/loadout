# Shop paper catalog

Scoped brief, 3 December 2026. Binds to DESIGN.md and the current Field Zine rules in docs/design/system/ui-theme.md.

## Direction

A quiet parts catalog for builders, not a control dashboard: existing graphite/cream cut-paper sheets, pixel names, mono Ore prices and rust selection. Preserve the shared palette, fonts, paper edges, section tabs and button behavior. No new assets or motion. Impact 4, fit 5, feasibility 5, performance 5, consistency risk 1.

## Flow and components

- One compact GET toolbar: Search the shop, Search, a native Field/Select named Sort items, and the existing Affordable only URL toggle. JavaScript retains debounced search and applies sort immediately; without it Search applies the form. Category, affordability, sort and query survive navigation; page resets when filtering.
- All four data-derived track discounts remain readable as small linked text, not four stat cards. Keep the list name and track destinations.
- Existing Tabs renders the category links directly before the product sections. Keep Filter by tag as its accessible name. The mobile strip scrolls internally and reveals focused/current links.
- Keep Recently added, Within reach and the paged catalog, their data and empty states. Paper product cards emphasize an inset photo, full name, written tracks and clear Ore price. No changes to pricing, locks, availability, stock, requisitions, ordering or saving. Detail page keeps the same photo and price components.
- Shared filters become plain wrapping text choices; only the selected choice gets a paper label and rust lower edge. FilterGroup has no ruled frame or inset panel. Labels stay compact and secondary. Single-link toggles keep their names and destinations, without an outlined label box. Exclude .ui-choice from the new filter treatment; section tabs are unchanged.

## Responsive and accessible states

Desktop target: first product card above 450px at 1440x900. At 390px, compact search/action row followed by sort/toggle, readable wrapping discounts and one category strip. Preserve two product columns at default phone text; enlarged text may use one column. At 320px and 200% reading size, controls, full names and prices remain readable without page-level horizontal scroll. Keep 44px targets, 52px larger controls, global focus rings, forced-colour selection, strong contrast and both themes. No added animation; reduced motion keeps existing static fallbacks.

Loading retains prior results with aria-busy on the toolbar. Empty/no-match/affordable-only states and reset links remain. Server errors use the existing route boundary; refresh/back and no-script navigation remain URL-owned. No new offline or session logic.

## Acceptance

Inspect Shop, item detail, Ideas, Explore, Orders, Suggestions and Leaderboard on the existing server, without data-mutating actions. Measure first-card position, overflow, targets and focus; inspect dark/light screenshots and run axe. Run typecheck, lint, unit tests and design-debt; never build, restart the server or run e2e specs. Update only truly changed browser assertions and report them. Implementation stays with the assigned owner; no further delegation.
