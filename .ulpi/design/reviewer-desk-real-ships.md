# Reviewer desk: pages that only worked on sample data

**Status:** record written 23 Dec 2026, after implementation. It is not the before-code spec that [`ui-skills.md`](../../docs/development/ui-skills.md) asks for, the seven UI skills were not loaded for this pass, and the owner has not reviewed it. Staging only: see [`staging-posture.md`](../../docs/development/staging-posture.md).
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md) and the existing reviewer primitives. No new colours, fonts, motion, icons or sprite assets.

## Design read

The same desk with the same parts. Where an action is not built for real ships the page says so; where a value is saved the page says where.

## What changed

| Place | State or wording |
| --- | --- |
| Review history, feed and reviewer pages | An hour correction is its own row, "Corrected hours", with the entry, both values, the new total and the reason |
| Review, "Recently reviewed by you" | A project is a link only where its page opens for this viewer; otherwise it is plain text |
| Reviewed tab | The column is "Reviewed" with the verdict date, newest first, not a wait that keeps counting |
| Queue rows | Ctrl, Cmd, Shift and middle click leave the current tab where it is |
| Project list and detail | A real ship shows its own track. Actions that only exist for samples redirect with "That is not built for real ships yet, so nothing was changed." |
| New form | A key already in use is refused with a message. The close time is labelled "Closes at (UTC)" |
| Age exceptions | The optional field takes the ship number (`#100003`) and the list shows the same number |
| Public review queue | The bar fills as a project nears the front |
| Settings | One status line: "Changes are saved to your account.", "Kept for this server run only." or "Not stored yet. Changes apply until you reload." With nothing to keep them, the macro editor is replaced by a sentence saying so |

## Responsive behaviour and accessibility

No layout changes. All new states are text, with no meaning carried by colour alone. Notices use the existing `Flash`. The progress bar is named "Progress through the queue".

## Checks

Unit and database tests beside the changed code. No browser pass and no axe run were made.
