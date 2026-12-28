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

## 28 Dec 2026: plates on the project and journal screens

Follows [platform-plates.md](platform-plates.md). What each part holds is unchanged; this is where it sits.

- **Project page.** The page header has the title, the track and status, and the three actions (New journal entry, Ship, Edit). Under it, from 1024px, the cover stands beside the description, the hours (a plate with two figures) and the loadout. Then the journal cards.
- **Edit.** The same page header, then one ruled row per part.
- **Public project.** Laid out like the owner's page: kudos and Save in the header, the facts, links and Toolbelt beside the cover, and the comments beside the box that adds one.
- **Journal entry.** The title is the page title, with the writer, hours and date under it. The entry is the one torn sheet. With photos the page is full width and they stand beside the text; without, it is a centred reading column.
- **Journal writer.** Laid out like Ship: the fields on one plate, and from 1024px the guidelines and the Save button beside them. On a phone the guidelines come first and Save last.

At the 150% and 200% reading sizes every one of these is a single column.
