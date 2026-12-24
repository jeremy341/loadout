# Reviewer desk: fixes to the single ship screen

Scope: `app/(reviewer)/reviewer/review/[id]/**` and the parts it renders (`ReviewForm`, `ReviewVerdictBar`, `ReviewDetailTabs`,
`AiTimePanel`, `FraudChecksPanel`, `ProjectNotes`, `review-form.css`). Binds to `DESIGN.md` and to
[reviewer-form-v2.md](reviewer-form-v2.md). No new colours, fonts, motion, routes or features.

## Design read

Reading this as: a working tool for reviewers who decide many ships a day. Each fix makes the screen tell the truth about what
happened or what was checked. A control that cannot work is not shown. A check that did not run never reads as a pass.
Dials: variance 2, motion 1, density 5.

## Behaviour

1. **A verdict is never dropped.** During the 5 second Undo window, leaving the screen by any in-app route (Prev, Next, a link,
   an arrow or j/k, another desk shortcut) sends the verdict first, then nothing else changes. Undo stays the only way to cancel.
   Closing or reloading the tab still asks the browser's "leave page" question.
2. **Enter in a one-line field does nothing.** Only the verdict buttons and `Ctrl/Cmd+Enter` send a verdict.
3. **Journal decisions stay** until the builder ships again. Losing or retaking a claim changes nothing.
4. **Journal rows say their state**: "Not decided · counts in full", "Approved", "Lowered", "Rejected", "Sent back to clarify".
   Hours show to two decimals. State is text in a badge, never colour alone.
5. **Checks name what was not checked.** "Partly checked" or "Not run" in words, with the reason under it. No tick or "Clear"
   unless the whole check ran.
6. **Held ships** say "On hold", with who held it.
7. **First pass block** (final reviewer): hours logged, hours credited, and one line per cut entry with its reason.
8. **Saving a journal decision or a note stays where you are**: same tab, same scroll. The result shows beside the button.
9. **Short screens** (1280x720): the note field is visible without scrolling the panel past the fold. The pinned bar drops the
   key hints and tightens its spacing; repeated explanation text moves under "How this pass works".
10. **Dead controls are removed**, not disabled, when the action would always be refused.

## States

| Area | Working | Done | Error | Nothing to show |
| --- | --- | --- | --- | --- |
| Verdict on leave | sent in the background | the queue reflects it | the ship keeps its status; draft stays in the browser | no countdown: leaving does nothing |
| Journal decision | "Saving…" | "Saved." beside the button | message in a callout, typed values kept | read-only badges when you cannot decide |
| Note | "Adding…" | note appears, box clears | message by the box, text kept | existing empty state |
| Checks | existing | unchanged | existing | "Not run on this ship" |

## Accessibility

Result messages use `role="status"` (success) or `role="alert"` (failure). Focus stays on the control that was used. Decision
badges carry words. No new keyboard shortcuts.
