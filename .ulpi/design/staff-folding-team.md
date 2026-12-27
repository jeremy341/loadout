# Staff pages: folded forms, one team list, fewer data notes

Visual rules stay with `docs/design/system/design-system.md`. Existing components from `reviewer-dash/app/_ui/ui.tsx` only; no new
tokens, motion or art.

## Flow and states

- Create forms (community goal, operation, age exception, review field) sit in a closed `Details`. They open when the last try was
  refused; goals also open when there are none.
- Team & roles: one "Add person" form (role, name for reviewers, handle or Slack ID), one people list with a role filter (`?role=`).
  A person shows every role they hold, each with its own Remove. Owners are read-only. Reviewers are removed from their own page.
  Role explanations are folded under "What each role can do".
- Data notes: none where changes are saved. Where invented rows can be listed (local or preview), one "Sample data" line stays.
  The Budget "Read only" line stays.

## Responsive and accessibility

- The list stacks on phones (`stk`). The filter uses the wrapping tab strip with `aria-current`.
- Every Remove names its role and person for screen readers. Disclosures are native `details`.

## Acceptance

- No form, permission check or confirm text is lost. No sample row is shown without a sample label.
