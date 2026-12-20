# Re-ship clarity on the review desk

**Status:** Scoped implementation brief, 21 Dec 2026.
**Owner decision:** a re-shipped ship should not pile up flags the way Pixl's dashboard does, and the desk offers no control that does nothing (owner, 21 Dec 2026).
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [reviewer-orchard-layout.md](reviewer-orchard-layout.md) (the desk's look), [reviewer-form-v2.md](reviewer-form-v2.md) (the verdict form).
**Surfaces:** the review page (header, evidence sheet, Journals tab, automated checks, Actions), the verdict form, a reviewer's page.
**Skills:** the seven UI skills in `docs/development/ui-skills.md` were not available in the session that made this change, so none was loaded.

## Rules

- An update ship shows one "Update ship" card: the hours approved before, the new hours and the builder's change note ("The builder wrote no change note." when empty). The header has no separate Update badge on the review page.
- The Journals tab lists this ship's entries, each with its hours form. Entries approved on an earlier ship fold under "Approved on earlier ships (N)": read only, showing the hours credited, with no claimed-versus-credited flags and no hours form. The tab count is this ship's entries.
- The automated checks list only this ship's results (checked at or after its last submission). A kind that has not run yet is named in one line ("Not run on this ship yet: ..."), and the last ship's results fold under "From earlier ships (N)".
- Removed: the AI draft panel and its grant, the "Extend hours cutoff" form and the "AI-usage check" lines. None of them did anything. Fraudy's AI-usage estimate stays in the automated checks.

## States

| Surface | Empty | Present |
| --- | --- | --- |
| Update card | not shown on a first ship | hours line when hours were approved before; change note always |
| Journals | "No journal entries" when there are none at all; "No new journal entries on this ship" when every entry is earlier | current list, then the fold |
| Automated checks | panel hidden when there is no row at all | current list, the not-run line, then the fold |

No new components, tokens, fonts, assets or motion: the card is the existing note callout, the folds are the existing `hc-details` disclosure, and the rows keep their badges. A fold is a native `<details>`, so it opens with the keyboard and reads its summary to a screen reader.
