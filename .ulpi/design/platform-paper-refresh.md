# Platform paper refresh (scoped brief, 21 Dec 2026)

Owner-approved. Surface: the participant platform shell, a new home page at `/dashboard`, and Projects (list and detail). Other pages are out of scope until the owner has judged the look. Identity is locked in [DESIGN.md](DESIGN.md) and the design system; the reference is the current public homepage and Docs.

**Design read:** the dashboard is the same field manual as the homepage: cut paper on engineering grid, large pixel headings, one accent (blue in dark, the existing yellow and rust in light).

## Problems being fixed

Narrow column and small faint text at 1920px; salmon titles against the homepage's blue; flat sidebar and top bar; no large moment on any page; `/dashboard` only redirects.

## Shared contract

- **Accent:** in dark, `--pf-paper-title` and active tab marks follow `--pf-ac`. Light theme keeps its rust and yellow. Track colours and status colours keep their meaning.
- **Width:** `--pf-content-max` is the one page column width. About 920px by default and 1200px from 1600px up. Pages do not set their own wide widths.
- **Type:** page titles scale up to about 56px on wide screens; body text steps up one size from 1600px. Reading-size settings keep working (`--reading-scale`). Muted text stays at least 4.5:1.
- **Sheets:** use `.pf-paper` and the existing `--pf-paper*` tokens. Do not copy the edge recipe.
- **Edge boil hover:** `a.pf-paper` and `.pf-paper.pf-boil` get the homepage's moving-edge hover. Pages only add the class.
- **Motion:** off under `prefers-reduced-motion`, `data-motion-paused`, strong contrast and forced colours.
- **Phone:** designed at 390px first. No horizontal overflow, 44px targets, one column.

## Home page (`/dashboard`)

Reverses the 16 Nov removal of Overview, on the owner's new request. Real data only, nothing invented. In order:

1. A greeting title and the one next step (the newest unfinished project and what it needs, or "Start a project") with one primary action.
2. Ore: confirmed and pending, linking to the Ledger.
3. Working towards: the first saved shop item with its price and how far the confirmed Ore gets; with nothing saved, a link to the Shop. Prices are labelled provisional; ordering is not open.
4. The four track levels.

No other sections. The sidebar gets a "Home" link first. Empty, new-account and signed-out states must render.

## Projects

The list: wider grid, covers that differ per project (track colour, initial, status) instead of one repeated icon, clearer hours and next step. The detail page: larger title and cover, the stage and next step as the lead moment, the rest unchanged in content.

## File ownership

| Owner | Files |
| --- | --- |
| A, shell | `styles/platform/*`, `app/_components/platform/{platform,shell,minimal,page-tops,page-polish,ledger}.css`, `components/shell/*`, `components/ui/PageHeader.tsx`, `page-header.css` |
| B, home | `app/(platform)/dashboard/(shell)/page.tsx` and its loading state, new `app/_components/platform/home/*`, new `lib/platform/home-data.ts` and test, `lib/platform/nav.ts` and test, redirect config for `/dashboard`, `e2e/phase1-decisions.spec.ts`, `e2e/ledger.spec.ts` |
| C, projects | `app/(platform)/dashboard/(shell)/projects/**`, `ProjectsGridCard`, `ProjectCover`, `ProjectsEmpty`, `NewProjectLink`, `ProjectTabs`, `ProjectLoadout`, `ProjectTimeline`, `StageProgress`, `projects*.css`, `project-*.css`, `cover-art.css` |

A file outside your row is not edited; report the need instead. Paths are under `apps/landing`.

## Acceptance

`bun run typecheck`, `bun run lint`, `bun run design-debt` (counts may not rise) and relevant `bun test` pass; no overflow at 390px and 1920px; keyboard focus visible; both themes legible; no new feature beyond this brief.
