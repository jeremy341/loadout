# Dropdowns, other form controls and the commit table

Owner request, 28 Dec 2026: UI work on the Git commits table, and style the dropdowns and other controls across the application.
Binds to `DESIGN.md`: native controls, semantic HTML, existing tokens. No new dependency, no new colour, no new radius.

## Read

A desk tool that reviewers use all day, and the participant platform's paper theme. Each surface keeps its own look. The work
finishes controls that still show the browser's defaults; it does not restyle what is already drawn.

## Dropdowns

The elements stay native `<select>`. Where the browser supports `appearance: base-select` (Chrome and Edge 135+, Safari 27+) and
the pointer is fine, the open list is drawn too. Everywhere else, and on phones, the browser's own list and picker stay.

| | Reviewer desk | Participant platform | Accessibility dialog |
|---|---|---|---|
| Closed box | existing desk control, chevron | existing paper box, cut-paper arrow | existing hard-edged box |
| List | `--surface`, hairline edge, control radius, overlay shadow | `--pf-paper`, 2px ink edge, square, hard offset shadow | dialog paper, 2px edge, hard shadow |
| Option | 32px row, tile radius | `--pf-control` row | 44px row |
| Hover and focus | tinted row, focus ring inside | tinted row, focus ring inside | inverted row |
| Selected | semibold and a tick | bold and a tick | bold and a tick |

No open or close animation: the desk opens these many times a day, often from the keyboard.

States: closed, hover, focus, open, selected, disabled (dashed edge), invalid (existing). Forced colours use system colours.
Long lists scroll inside the list, not the page.

A drawn box is only as wide as the value it shows, which would move a filter row on every choice. The select's labels go in
`data-options` (`components/ui/optionLines.ts`) and are set unseen under the value, so the box stays as wide as its longest option.

Selects with `multiple` or `size` are left alone.

## Other controls (reviewer desk)

- Radio: drawn like the checkbox beside it (16px circle, filled dot when chosen).
- Date and date-time: the calendar button is quiet until hover, with a pointer cursor. The calendar itself is the browser's.
- File: the existing button gains a hover state.
- Checkboxes and switches are already drawn and do not change.

## Commit table

Columns and their order do not change, and neither do paging, search, the author filter, the diff row or the hover preview.

- **When**: the date on the first line, the time and the gap to the previous commit under it in muted text. The full stamp is the
  cell's title. Stacked (narrow) rows keep it on one line.
- **Message** is the row's subject: medium weight, and the toggle fills the cell. An open row stays tinted so the diff below
  reads as part of it.
- **Lines** and **Coded** are right-aligned with tabular figures, so sizes and time compare down the column.
- **Coded**: a normal value is plain text; the word "coded" shows only in stacked rows, where the column head is hidden, and is
  still read out on wide ones. Under two minutes stays a red badge, so it stands out more than before.
- **Commit** and **Author** are quieter than the message.

## Check

Before and after captures, dark and light, 1440px and 390px, with a list open. Keyboard: open, move, choose, Escape.
`bun run design-debt` does not rise; typecheck, lint, unit tests and the reviewer end-to-end specs pass.
