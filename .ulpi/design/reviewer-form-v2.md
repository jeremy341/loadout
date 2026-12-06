# Reviewer desk: the single review page and its form (v2)

Scope: `app/(reviewer)/reviewer/review/[id]/**`, `reviewer-dash/app/_components/ReviewForm.tsx` and the parts it renders,
`reviewer-dash/app/actions-review.ts`. Binds to the desk's existing quiet look (Pixl layout, `admin.css` `hc-*` classes, the
egg-style tokens). It does not use the paper look or `--pf-*` tokens. Source audits: review audit items A1 to A10, permissions
audit M1 and M5.

## Design read

Reading this as: staff product UI for trained reviewers who run this loop dozens of times a day, with a quiet utilitarian
language (Pixl layout, flat surfaces, one accent), leaning toward the desk's own `hc-*` system. The design-taste skill says it is
for marketing pages, so only its state, a11y and anti-slop checks apply; no new fonts, colours, gradients or motion are
introduced. Dials: variance 2, motion 2, density 5 (a working tool: every control stays, order and reach change).

Differentiation anchor: the verdict bar. Wherever you are in the form, Approve and Request changes sit pinned at the bottom of the
panel, with the credit sentence beside them and the shortcut keys under them.

## What changes (and what must not)

Layout
1. Form order: **Verdict** (note to the builder, change reason, hours to credit) first, then **Audit notes**, then **Submission
   details** (collaborator hours, track and credit, flags), then **Options** (two checkboxes, macro invitation). Edit submission
   (collapsed) moves under the form. Every field and every action stays.
2. Verdict bar: sticky at the bottom of the right panel. Holds the save status or the send countdown, the three verdict buttons,
   the credit sentence, the key hints. Mobile: sticky above the Prev/Next bar.
3. First pass note: for final reviewers the Review tab starts with a compact "First pass" block (who, verdict, credited hours of
   claimed, deflation, their note). It replaces the same card on Overview (moved, not removed). The pipeline strip stays on Overview.
4. One ban path: the verdict bar's ban button ("Propose ban" at first pass, "Ban project" at the final pass). The Actions tab
   ban form is removed and replaced by one line pointing to the verdict. `banProject` stays exported: the project page uses it.

Behaviour (owner approved)
5. Claim on first edit. The form shows straight away. The ship is claimed the first time the reviewer edits any field, presses a
   verdict, or uses a shortcut that needs it. Viewing never claims. The claim goes through a server action that uses the exact gates
   of `beginReviewClaim`. A visible line says "Not claimed yet" with "Leave without claiming". Preview mode stays for people who may
   not review (own project, no_review, held, banned, other stage) and for a ship another reviewer holds.
6. Undo window 10 s to 5 s. Same Undo, same Send now, same saved result.
7. Next follows the redirect rule. One function (`nextReviewId` via `nextReviewTarget`) feeds both the redirect after a verdict
   and the keyboard/button Next. No next ship: both go to the queue.
8. Shortcuts. `N` focus the note, `T` then `R`/`A`/`O`/`N` switch panel tabs (not `G`: the desk already uses `g` then `o`/`r` to go to Overview and Review), `Ctrl/Cmd+Enter` Approve, `Ctrl/Cmd+Shift+Enter`
   Request changes, `Esc` while the countdown runs is Undo. Single keys never fire while typing in a field. Ban has no shortcut.

Gate alignment
9. M1: `unshipProject` and `sendBackToFirstPass` enforce what the page shows: owner or final reviewer, the ship's stage, not held,
   queue limit, not the viewer's own project. Real ships: owner only, as `mayUnship` says. The page shows the forms by the same
   rules (one helper, `reviewGates.ts`).
10. M5: the verdict form is not shown to the project's own owner, nor to an owner with the no_review marker.

## States

| Area | Idle | Working | Error | Empty or blocked |
| --- | --- | --- | --- | --- |
| Claim | "Not claimed yet" line | "Claiming..." (buttons stay enabled; a verdict waits for it) | message from the gate, form kept, buttons disabled, "Try again" | other reviewer holds it: preview card, "Try to claim" |
| Draft save | Autosaves as you type | Saving draft | Draft kept in this browser only | n/a |
| Verdict | buttons | "Sending your verdict in Ns" with Undo and Send now | bounce message in the bar, focus on it | disabled while busy |
| Claim lost (30 min lock ran out) | | | "Your claim ran out" message, claim retaken | |

## Components

- `ReviewForm` (client): sections in the new order; owns claim state, countdown, draft.
- `ReviewVerdictBar` (client, in the same folder): sticky; props `secondPass`, `pendingVerdict`, `undoLeft`, `creditLine`,
  `onVerdictSelect`, `onUndo`, `onSendNow`. `role="status"` live region for the countdown (announced once).
- `ReviewFirstPassContext` (server-safe): first-pass summary for final reviewers.
- `ReviewShortcuts` (client): adds the new keys; picks real DOM targets by `data-` attributes so validation, disabled and busy
  states behave exactly like a click.
- Styles in `reviewer-dash/app/_ui/review-form.css` (prefix `rf-`), tokens only from `admin.css` (`--surface`, `--border`, `--sunken`,
  `--background`, the `hc-*` buttons). No raw colours, no new fonts, no off-list breakpoints (uses `lg`).

## Accessibility

- The verdict bar is a labelled group (`role="group"`, `aria-label="Verdict"`). Buttons keep their names; `aria-keyshortcuts` on
  Approve and Request changes.
- The countdown text is `aria-hidden`, the sr-only live region says it once. On start, focus goes to Undo; Esc undoes; on undo focus
  returns to the verdict buttons (existing behaviour kept).
- Shortcuts are ignored with a modifier (except the two Enter chords), while typing in input, textarea, select or contenteditable,
  and when `defaultPrevented` (the tablist arrow keys keep working). Hints are text, not colour.
- Sticky bar never covers the last field: the form gets matching bottom padding. Target size 36 px or more. Reduced motion: no motion
  added.

## Acceptance criteria

1. At 1440x900 and 1366x768 the verdict buttons are visible without scrolling the panel, with a long form.
2. Opening a ship shows the form with no click. Nothing is claimed until the first edit. A second tab opened on the same ship
   cannot claim over the first (it gets the gate's message).
3. A role that may not review, or may not claim, sees no form and the action refuses.
4. Countdown is 5 s; Undo cancels; the stored verdict equals what was typed.
5. Next (button and key) and the redirect after a verdict land on the same ship.
6. All shortcuts above work, none fires while typing.
7. Unship and send back are refused for the roles and ships the page hides them from.
8. `bun run design-debt` does not rise. Lint on changed files is clean.

## Build handoff

Target: `nextjs-senior-engineer` (App Router, server actions). Design system: the desk's own `hc-*` classes (`admin.css`), no
library. "Implement exactly this spec. Do not redesign the desk or add features."
