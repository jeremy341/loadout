# Project and journal review fixes (24 Dec 2026)

Binds to [DESIGN.md](DESIGN.md). State and copy changes on existing screens: no new tokens, styles, motion or art.

## Held project (owner decision: a hold stops the builder taking the ship back or deleting the project)

- Ship page, submitted and held: the "Take it back" button is not rendered. The status line reads "Submitted. This project is on hold while something is checked, so you can't take it back or delete it."
- Project page, Settings, Danger zone, held: the delete button is replaced by the same sentence, in the muted line used for approved hours.
- Who holds it and why are never shown.
- Server actions refuse with the same sentence, so a stale page says it too.

## Collaborator

- A collaborator opening the project address (from the invite notification) gets a read page, not a 404: title, owner, status, description, links, their own place on the project.
- Invited: Accept and Decline. Accepted: "Leave project", which asks once before it acts.
- Anyone else still gets a 404. No journal, ship or settings controls.

## Journal photos

- The writer shows only the photos of the entry being written: a new entry shows the unattached ones, an edit shows that entry's own.
- A photo added while editing stays off the entry until Save.

## Acceptance

- Keyboard reachable with the existing Button and Dialog components; errors announced by the existing live Callout.
- No new colours, fonts or breakpoints (design-debt counts do not rise).
