# Explore, public project and track pages: layout pass

**Status:** building, 27 Dec 2026. Layout only, following [platform-layout-home-project-shop.md](platform-layout-home-project-shop.md): sidebar, torn paper, pixel headings and tokens stay. Only real objects (a project, a journal entry) are paper sheets. This replaces the "Public project" layout in [explore.md](explore.md).

## Explore (`/dashboard/explore`)

- The first project of the unfiltered feed spans the row from 900px up: picture beside title, description and author. It is the first in the existing order, so no "featured" label is claimed. A search, a track, Saved or a later page shows the plain grid.
- A card shows the project's uploaded cover when there is one, else the drawn cover.

## Public project (`explore/[id]`)

- **Head.** Cover large in a sheet; beside it title, byline, track, description, kudos and Save. Stacks under 900px and at 150% and 200% reading size.
- **Facts, then Links beside Toolbelt.** On the page, between rules.
- **Journal.** The owner page's card row (newest first, arrow buttons and keys). A card opens `explore/[id]/journal/[entryId]`, read only, with the same visibility rule as the project. One line under the row says who started the project and when.
- **Comments.** Ruled rows and the reply box, not sheets.

## Track pages

The level strip and the two Docs links sit on the page, divided by rules.

## States and accessibility

No entries: heading and one sentence. No links: no Links section. Draft or in review: the existing notice. Unknown, banned or missing entry: 404. One `h1`, a heading for every section (the facts heading is screen reader only), 44px targets, existing focus rule, no new motion.
