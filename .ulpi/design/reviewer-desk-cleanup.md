# Staff desk: clean-up pass

**Status:** brief written 23 Dec 2026, before the change. Staging only.
**Binds to:** [DESIGN.md](DESIGN.md), [reviewer-orchard-layout.md](reviewer-orchard-layout.md) (look, tokens, frame) and
[reviewer-desk-staging-honesty.md](reviewer-desk-staging-honesty.md) (sample and not-connected words).
**Scope:** `app/(reviewer)/reviewer/**` and `reviewer-dash/app/**`. Layout, wording and states only. No new colour, font, icon,
sprite, motion, route or feature, and no change to review rules or data.

## Design read

A staff tool read for hours. The pass removes repetition and things cut off at the screen edge. It adds nothing to look at.
Dials: variance 2, motion 1, density 7.

## Rules

1. **One note about the data per page.** A page says once where its rows come from. When a page draws its own note, the header
   draws none. The words "Sample data" never appear twice in one note.
2. **Only true notes.** Built-in macros are not sample rows, so Macros carries no note. A page whose rows are real does not say
   they are sample.
3. **A control that cannot work is not shown.** Erasure shows its plan and one sentence, not a disabled field that asks to be
   typed in.
4. **A missing page stays in the desk.** A signed-in staff member gets the desk shell, one sentence and a link to the review
   queue. Anyone else keeps the public 404.
5. **The double-dip banner is read, not shouted.** Body-size text, the title once, one line per matching thing.
6. **Nothing is cut off sideways.** Under 900px a table stacks into one block per row, and tab strips and filter chips wrap.
   The fulfilment progress steps run down the page under 560px.
7. **A phone bar is one row** where it can be: menu, wordmark, search, then the account controls. The development-only account
   switcher may take a second row.
8. **Sticky things never cover a field.** Below the two-column desk the verdict bar sits at the end of the form. It sticks only
   while a verdict is waiting to be sent, so Undo stays in view.
9. **The pager appears only when there is something to page.** A list that fits the smallest page size shows no size picker and
   no page buttons.
10. **One way to ask.** A button that removes, closes or cannot be taken back asks first, with the browser's confirm that the
    other desk buttons already use.

## States

| Area | Normal | Nothing to show | Narrow screen |
| --- | --- | --- | --- |
| Table | ruled rows | one empty state | one block per row, column names beside values |
| Pager | range, size, pages | hidden | wraps |
| Missing page | heading, sentence, link | n/a | same |
| Verdict bar | sticks in the review panel | n/a | end of the form |

## Accessibility

Column heads stay in the accessibility tree when a table stacks. Focus rings on tabs are drawn inside the tab so the strip
cannot clip them. Touch targets stay 44px at 760px and below. Status is still a word plus a shape.

## Acceptance

1. No page shows two data notes, and no note repeats "Sample data".
2. No staff page scrolls sideways or cuts a table, tab strip or chip row at 390px or 820px.
3. At 390px the bar is at most two rows, one without the development account switcher.
4. An unknown address on the review host shows the desk not-found page to staff and the public 404 to everyone else.
5. Lint, typecheck, unit tests, design debt and the reviewer browser specs pass.
