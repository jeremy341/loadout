# Review desk: per-person hours and review fields

**Status:** Scoped implementation brief, 21 Dec 2026.
**Owner decision:** team ships can be deflated per person, and owners can add their own questions to the review form (owner, 21 Dec 2026).
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [reviewer-orchard-layout.md](reviewer-orchard-layout.md), [reviewer-evidence.md](reviewer-evidence.md).
**Surfaces:** the verdict panel's hours block and a new "Review questions" block, Review settings' new Review fields tab, the Reviews tab of a ship.
**Skills:** the seven UI skills in `docs/development/ui-skills.md` were not available in the session that made this change, so none was loaded.

## Rules

- Per-person hours: under the credited hours, a team ship lists each person with entries on this ship, one number box each (step 0.1, at most their hours). A one-line caption says the ship total still caps the team. Lowering any box asks for the deflation reason.
- Review questions: a block between the hours and the audit notes, titled "Review questions", one input per field in the owners' order. A required field reads "(required to approve)" after its label; help text sits under it. Tick box, number box, two-line text box or a choice list with "Choose…" first.
- Review fields tab: the list of live fields (label, type, "Required to approve", tracks), each opening to an edit form with Move up, Move down and Archive; an "Add a field" card; archived fields under "Archived" with Restore. At most 20 live fields.
- Reviews tab: a verdict with answers shows "Review questions" with one "Label: answer" line each.

## States

| Surface | State | Shown |
| --- | --- | --- |
| Review questions | none for this ship | the block is not shown |
| Approve | a required field unanswered | the form's step error naming the field; the server refuses the same |
| Review fields tab | none yet | "No review fields yet" empty state |

No new components, tokens, fonts, assets or motion: inputs, checkboxes, native selects, badges, cards and `hc-details` folds are the existing ones.
