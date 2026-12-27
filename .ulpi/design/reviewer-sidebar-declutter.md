# Ship page sidebar: bug fixes and declutter

Replaces the key hints and help text rules in reviewer-form-v2.md. No required field or review rule changes.

## Bugs

- Time split: "logged" matches the rows and bar. Hackatime is a separate evidence line outside the total. Credited hours do not change.
- The Undo countdown stays visible whichever tab is open.
- A long final pass shows the verdict buttons without scrolling.
- The pinned tabs do not cover the warnings.
- Actions does not point to a ban button the viewer does not have.
- An empty Approve goes to the first missing field, in page order.

## Declutter

- No key hint rows. The keys keep working and are listed in the shortcuts window.
- One line of help per field.
- No Submission details panel. Credit is shown once, by the buttons.
- Options and per-person hours are folded.
- Change-reason buttons appear after "Request changes"; a second press sends.
- Above the buttons, a list of what Approve still needs; each item moves focus to its field.

## Checks

Keyboard and focus for every change, axe in light and dark, 1920, 1366 and 390 wide.

## Order

As in Pixl: hours, audit notes, note to the builder, options, pinned buttons. The bar shows the credit, one "Still needs" line and the buttons.

Left column: what Pixl shows first, in its order, then contributor details and LOADOUT checks. "Leave without claiming" is removed; "Review queue" does the same.
