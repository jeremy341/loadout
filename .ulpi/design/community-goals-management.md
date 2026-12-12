# Community goals management

**Status:** Scoped implementation brief, 9 Dec 2026.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [`reviewer-pixl-port.md`](reviewer-pixl-port.md), and [`reviewer-shell-v2.md`](reviewer-shell-v2.md). This supersedes the Community Goals data decision in [`reviewer-production-data-seams.md`](reviewer-production-data-seams.md).
**Surface:** `/community-goals` in the owner-only reviewer desk.
**Audience:** The LOADOUT owner maintaining goals shown to participants.

## Design read

Keep the existing Pixl reviewer desk language: a quiet owner tool with compact cards, semantic headings, visible labels, native form controls, and the existing `hc-*` tokens. The existing Era summary stays read-only. This page manages the separate `CommunityGoal` rows read by the participant Community page.

## Flow and states

1. The existing owner page guard runs before the database read. Every create, edit, and delete action checks the owner role again on the server.
2. The page lists saved `CommunityGoal` rows and has a blank create form. It offers no sample values, default progress, or seeded goals.
3. Each row can be edited in place or deleted after the existing confirmation step. Saved values are re-read after each change.
4. A goal with key `era-threshold` remains excluded from the participant Shared goals list because the Era summary already carries that figure.
5. Validation and database failures return a visible error; a successful write returns the existing saved confirmation. An empty database shows an honest empty state.

## Fields and data boundaries

- Owner supplies the key, title, body, current value, target value, optional end date, and optional met/closed date. Create-form values are blank until entered.
- Validate key syntax and uniqueness, required text and length, whole-number progress (`current >= 0`, `target > 0`), and calendar dates on the server.
- These fields are published on the participant Community page. Keep personal information out of goal copy. Audit rows record the actor, goal id, action, and non-freeform change details; they do not copy the goal body.
- `CommunityGoal` has no person/author relation. These are shared staff-authored public records, not participant account data; account export and erasure remain unchanged.
- Do not add a schema migration or seed rows.

## Components and accessibility

- Preserve the read-only Era summary and the reviewer page shell. Use the existing `PageHeader`, `Card`, `Field`, `Input`, `Textarea`, `EmptyState`, `Flash`, `Badge`, and `ActionButton` components.
- Use one labelled form per create/edit operation, a separate confirmed delete action, and visible status words for open/closed state.
- Keep native keyboard order, visible focus, semantic headings, and error text. At 375 px the forms stack in one column and the page has no horizontal overflow.
- No new icon art, motion, route, or design tokens.

## Acceptance

- An owner can create, edit, and delete a real `CommunityGoal`; the participant Shared goals section reflects those saved fields.
- Each write is owner-gated, server-validated, and committed with its audit event in one transaction.
- A fresh database has no goal rows until the owner creates them in this UI.
- The saved-data notice matches the database-backed behavior. Existing participant display behavior and the special Era key are preserved.
- Capture the desktop and 375 px editor states outside the repository. Run the required type, lint, test, design-debt, axe, and main-flow browser checks.
