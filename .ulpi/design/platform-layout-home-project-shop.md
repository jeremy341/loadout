# Home, project page and Shop layout

**Status:** building, owner approved the mockups on 27 Dec 2026. Layout only: the paper sheets, torn edges, hard shadows, colours, faces, sprites and sidebar stay as the design system and [platform-shell.md](platform-shell.md) have them.

## Home (`/dashboard`)

- Lead row: the next step (current project, track, logged hours, ship-check meter, one filled action) beside the saved item being worked towards. Stacks under 1024px.
- "Your loadout": the four tracks on one sheet, each with its level and the hours to the next one.
- Other projects, and This Era when there is one. An example Era is labelled "Sample preview".
- The separate Ore sheet goes: the top bar chip shows the balance, and the goal sheet names pending Ore.

## Project page (`/dashboard/projects/[id]`)

- Head: small cover, title, facts, description. Then one sheet with the stage route and the next step.
- Main column: figures, then tabs Journal, Toolbelt, Settings, plus Hardware for a Hardware project.
- Side column: the ship checklist (replaces the Ship tab and the Loadout sheet's ship kit), cover upload, then track level, tool slots, links and collaborators on one sheet, then activity. Under 1100px the checklist comes before the tabs.
- Each failing check has a "Fix" link to where it is fixed. The ship page and the server still decide.

## Shop (`/dashboard/shop`)

- The first saved item is the goal, in a sheet above the filters.
- "Recently added" goes. "Within reach" and "All items" stay. Each card shows how far confirmed Ore gets: "Enough Ore" or hours to go, in words as well as blocks.
- The provisional notice stays visible, more compact.

## Accessibility and states

One `h1` per page, headed regions, words beside every meter (meters are `aria-hidden`), visible focus, 44px targets, one column at 150% and 200% reading size, no new motion. Empty states: no project, nothing saved, no Era, no other projects.

## 27 Dec 2026: Home removed

Owner decision: the rest of the sidebar stays and Home goes. Every Home rule above is withdrawn. `/dashboard` redirects to Projects, and the saved-item goal shows in the Shop only.

## 27 Dec 2026: project page as a showcase

This replaces the "Project page" section above.

- **Head.** The cover large, beside it the way back, title, description, one meta line (track, status, hours, approved hours) and three actions: New journal entry, Ship (with the checks left), Edit. One action is filled.
- **Loadout** (`ProjectLoadout.tsx`, 28 Dec 2026; replaces a row of text links between two rules). Slots under the cover, each group one link with its name over it: Source and Demo (name and host), the two Toolbelt slots, Hardware on a Hardware project (the tab row is hidden on the journal, so this is the way to that tab), and collaborators as initials. Solid is filled. Dashed is free, or waiting for an answer (a pending tool, an invited builder). A "+" marks a slot that can be filled now; on a locked project the Source and Toolbelt slots are blank instead. Groups are as wide as what they hold and wrap.
- **Journal.** Cards in a sideways row, newest first on the left, after a "Log a session" tile. Arrow buttons and the arrow keys move it. A card opens the entry's own page, where it is read, edited and deleted.
- **Hours.** The head counts journal hours plus Hackatime time on the projects chosen for this one. Figures that did not come from a live connection say "sample data".
- **Edit.** Its own view at `?tab=settings`: details, Hackatime projects (search and tick), cover, collaborators, visibility, delete, in one column.
- **Lock.** Hackatime projects cannot change while the project is submitted or approved, and none can be removed once it has approved hours.
