# Pixl-style journals

**Status:** Scoped implementation brief, 20 Dec 2026.
**Owner decision:** journals are secondary and work as Pixl's do (Pixl `apps/server/src/routes/journalRules.ts`, `routes/projects.ts` and the internal dashboard's verdict). No new look.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [projects.md](projects.md) (the journal and the ship check) and [focus-and-sign-in.md](focus-and-sign-in.md) (the journal writer), [reviewer-form-v2.md](reviewer-form-v2.md) (the verdict form).
**Surfaces:** the journal writer, the owner project page's journal, the ship checklist, the reviewer verdict form and guidelines.

## Rules

- A builder can ship with no journal entries. There is no entry-per-hours rule.
- An entry needs only a write-up. The title and hours are optional. Hours run from 0 to 100, kept to two decimals.
- An entry that logs time needs 100 characters of text per hour, and at least 100, checked when it is saved. An entry that logs no time has no minimum.
- Photos stay one per 4 hours, at least one, when uploads are on, up to the 6 an entry can hold.
- At review, the reviewer credits one total for the ship. An entry the reviewer never touched counts in full; cutting one entry is optional.

## What changes on screen

| Surface | Change |
| --- | --- |
| Journal writer | Labels read "Title (optional)" and "Time spent this session (optional)". The minutes select has five-minute steps, and keeps an unusual saved value as an extra option. The "not covered by an entry" note is gone. With no hours, the text counter reads "N characters. No minimum, because this entry logs no time." The guidelines list says the journal is optional. |
| Owner project page | No "Journal due" callout. The empty state says a journal is optional. |
| Ship checklist | No "At least one journal entry" or "Journal covers the hours logged" rows. A too-short entry still shows as a blocker, for entries written before the save check existed. |
| Reviewer verdict form | The line above the credit says journals are optional and an untouched entry counts in full. |

No new components, tokens, fonts, assets or motion. Every changed element keeps its existing class, label association and error wiring.

## Accessibility

The labels keep their `for` and `aria-describedby` links, the counter keeps its `data-met` state, and errors still land beside the field they concern. The existing axe checks on the project page and the writer cover the changed pages.
