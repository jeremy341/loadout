# Staff names in place of internal ids

Binds to [DESIGN.md](DESIGN.md) and the staff desk as built. Labels only: no new tokens, components, motion, icons or sprites.

## Problem

A signed-up staff account is identified by its Person id. That id must not stand where a person expects a name.

## Surfaces and states

| Surface | Account with a readable handle | Account identified by internal id |
| --- | --- | --- |
| Team & roles rows (owners and role cards) | handle, or the name with the handle beside it | name, with the id beside it, small and muted |
| Top bar and Settings, Account | name and handle | name only; no Handle row |
| Events "by", form decisions, form "last edited by" | name | name |
| Skip for now tooltip | "Skips the read-through for one hour. After that you are asked again." | same |

The id stays on Team & roles so an owner can tell two people with the same name apart. An id with no matching person is shown as it is.

## Behavior and accessibility

- Forms still submit the same identifier. Remove confirmations name the person.
- The id is ordinary text beside the name, not a tooltip, so keyboard and screen reader users get both.
- Rows wrap as they do now at narrow widths. No layout, focus order or motion change.

## Acceptance

- No internal id appears alone where a name is known.
- Seeded local accounts look as before.
