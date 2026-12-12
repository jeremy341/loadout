# Reviewer age exceptions

Status: scoped implementation brief, 9 Dec 2026. Surface: owner-only Review settings at `/review/age-exceptions`.

## Intent and design read

Let an owner review existing age-exception records and add one with its required justification. Keep the existing quiet, dense Pixl reviewer desk language from `reviewer-pixl-port.md` and `reviewer-shell-v2.md`; use the current reviewer components and `hc-*` tokens. This is a safeguarding-sensitive record, so show only the existing handle, optional project scope, and justification fields. Do not apply the participant Field Zine look.

## Approach and constraints

- Load rows through `listAgeExceptions()` and submit through `grantAgeException()` in the existing records data module.
- Gate both the page and server action with `requirePage("owner")`; use the authenticated owner's stable person id for the audit actor.
- Keep the existing 13–18 policy, exception behavior, validation, audit event, and optional project ownership check. No schema fields, migrations, or other eligibility changes.
- Keep the screen server-rendered with a native form; no client state or motion is needed.

## Flow and states

1. An owner opens the page; the server checks the owner role, loads the current list, and applies the existing URL pagination.
2. The owner enters a builder handle, a 20–400 character justification, and optionally the id of one project belonging to that builder.
3. The server action checks the owner role again, validates through the existing record rules, and calls the existing transactional grant function.
4. On success, return to the page and show the new record. On invalid input, unknown builder, duplicate, or invalid project, show an owner-only error and make no new record.

Cover populated and empty lists, pagination, success, and validation/database errors. The page remains live and database-backed in every environment; it must not fall back to preview fixtures.

## Components and responsive behavior

- Reuse `ReviewSettingsHeader`, `Card`, `CardHeader`, `Table`, `EmptyState`, `Field`, `Input`, `Textarea`, `ActionButton`, `Flash`, and `QueuePagination`.
- Keep the existing three-column table: Builder, Ship, Justification. Use the existing table wrapper for narrow-screen horizontal overflow.
- Stack form fields on small screens; allow the handle and optional project id to share a row on wider screens. Keep controls in normal document flow.
- Use explicit labels, native required/min/max constraints, visible server feedback, and the normal keyboard tab order. Do not rely on color alone for errors or success.

## Acceptance

- Only owners can read the page or invoke the grant action.
- The page renders database rows and can add one valid record with its audit event; invalid requests do not create either.
- Concurrent grants for the same builder produce one exception and one audit event.
- No changes to age eligibility, what an exception unlocks, or database fields.
- At 1440px and 375px there is no horizontal page overflow; any table overflow stays within its table wrapper.
