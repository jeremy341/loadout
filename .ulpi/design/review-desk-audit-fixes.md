# Review desk and rejected project: audit fixes

Scope: bug and usability fixes only. No redesign, no section moved, no field removed, Pixl's placeholder text kept.

## Review desk
- Narrow screens (below 1024px): a "Jump to verdict" button beside the queue link, shown only while the verdict form is open. It lands on
  the verdict buttons, leaving room above for the end of the note to the builder.
- Two columns: the form's gaps go from 16px to 10px, so the note to the builder starts higher.
- What the form still needs stays on the Review tab. Server refusals still follow the reviewer to other tabs.
- The queue says "Awaiting review" for a ship without a verdict.

## Rejected project (builder)
- The status pill and stage line say Rejected, never "In review" or "Second pass".
- While the journal is locked, the texts say it stays locked and that the project can be shipped again.

## Accessibility
The jump is a plain link: keyboard reachable, no motion added.

## Accept
At 390px the link reaches the verdict. At 1440x900 the note's label shows above the pinned verdict bar without scrolling.
