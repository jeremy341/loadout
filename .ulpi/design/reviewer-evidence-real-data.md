# Reviewer evidence from stored data

**Status:** Scoped implementation brief, 8 Dec 2026. Preserve the existing reviewer dashboard layout; owner review remains pending.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [`reviewer-pixl-port.md`](reviewer-pixl-port.md), and [`reviewer-production-data-seams.md`](reviewer-production-data-seams.md).
**Surface:** `/reviewer/review/[id]`, `/reviewer/projects/[id]`, and `/reviewer/players/[id]`.
**Audience:** Authorized reviewer staff and owners.
**Skills consulted:** `frontend-design-ui-ux`, `frontend-design`, `design-taste-frontend`, `emilkowal-animations`, `svg-design`, `pixel-art-sprites`, and `Pixel Art Animator`. The change reuses existing reviewer styling and adds no motion or visual assets.

## Design read

Keep the reviewer desk's existing Pixl-derived hierarchy and compact evidence panels. Make each number traceable to stored rows, name missing data plainly, and keep Lapse URLs as direct reviewer-only links.

## Flow and states

1. Existing reviewer and owner route guards remain unchanged.
2. Hackatime evidence reads the linked account, project mappings, daily rows, and sync status from the existing database tables. The review window is the project's creation date through its current submission date (or today when it has not been submitted).
3. For each contributor, show linked status, mapped project names, daily seconds, the total hours represented by those rows, applicable rule flags with their reason, and the last sync time/status.
4. If the person is not linked or has no rows for the project window, show “No Hackatime data” without a numeric total.
5. Lapse evidence comes only from non-empty journal `lapseUrl` values. Render the URL as plain text in an external link with `rel="noopener noreferrer"`; never embed or fetch it. Show an empty state when none are stored.
6. Existing sample evidence may appear only outside production or when `LOADOUT_REVIEWER_SAMPLES=1`; the reviewer’s existing sample notice stays visible whenever it appears.

## Components and interactions

- Preserve the existing tabs, keyboard behavior, role checks, and reviewer visual language.
- Hackatime evidence is read-only. Distinguish missing rows from a linked account with a failed or absent sync.
- Render daily totals with seconds as the unit and show only rows in the project window.
- Lapse entries are ordinary links; opening one never embeds media in the reviewer page.
- Player and project details use the same stored Hackatime mappings and hours rather than compatibility fields that are empty or fixture-derived for real accounts.

## Responsive and accessibility constraints

- Keep tables/lists readable at narrow widths; project names, dates, status text, and URLs may wrap without page-level horizontal overflow.
- Keep headings, labels, units, and empty states available as text; flags do not rely on color alone.
- Preserve visible focus and keyboard-operable tabs and links. No new motion, icons, or raster/vector assets.
- Run changed-path tests, the relevant accessibility check, `bun run design-debt`, typecheck, and `git diff --check`.

## Acceptance

- Real Hackatime links, mappings, daily seconds, totals, sync status, and rules-derived flags render from the existing tables.
- Missing links or rows never produce fabricated Hackatime totals.
- Lapse links come from journal rows and are never embedded.
- Sample fixtures are gated by environment and carry the existing sample notice.
- Reviewer roles, review scoring, policy, schema, and migrations are unchanged.
