# Project pages: journal work areas

Status: scoped journal implementation brief, 29 Nov 2026. Binds to `.ulpi/design/project-pages-stasis.md`, `.ulpi/design/DESIGN.md`, and the current design system.

## Design read

The journal is a working record inside the project workbench. The owner page supplies its titled Journal Panel; the journal body should make the timeline, each entry, and activity easy to scan without repeating the outer Journal heading.

## Components and states

- Keep `ProjectJournal` inside the owner page's Journal Panel. Preserve its entry total, due and locked callouts, empty copy and write action.
- Give the timeline its own titled Panel in the Journal tab. Keep the start marker, newest-first order, Markdown, attachments and owner actions unchanged.
- Render every journal entry in a titled Panel. Put the author, date, relative time, logged hours, Markdown, photos and edit/delete controls in the same entry card. Keep actions in the title bar when space permits and let them wrap on phones.
- Show the project's activity heatmap in a separate titled Panel using only its journal entries. Preserve the existing keyboard, tooltip, streak and empty-state behavior.
- On the focus writer page, use sibling Panels for the guidelines and compose form. Use one titled locked state when the journal is closed. Keep draft recovery, preview, validation, upload, delete confirmation and save behavior intact.

## Visual and accessibility constraints

Use the shared `Panel` primitive, hard edges and existing `--pf-*` tokens. The owner page's Panel title is the only visible Journal heading. Keep the platform's current dark theme and warm off-white light theme; add no colours, fonts, art, shadows, rounded corners or motion. Preserve heading order, labels, live errors, focus behavior, and 44px controls. Reflow without horizontal page scroll at 320, 390, 700, 900 and 1440px.
