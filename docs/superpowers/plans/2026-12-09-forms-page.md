# Participant Forms Implementation Plan

> **For agentic workers:** Follow the current repository task instructions. Keep the work on `feat/forms`; make one local commit after verification. Do not push or open a PR.

**Goal:** Let a signed-in participant complete an owner-authored form at `/form/[key]`, with server-validated, de-duplicated storage and correct privacy lifecycle coverage.

**Architecture:** Reuse the saved `FormConfig` and `FormSubmission` models. A server-rendered focus page reads one form and the viewer's submission state; a server action reloads and locks the form, validates the configured answers, and creates the reviewer-compatible JSON row. Account export includes the participant's submissions, and existing erasure removes them.

**Tech Stack:** Next.js App Router, React `useActionState`, Prisma/PostgreSQL, Bun tests, Playwright, existing participant UI primitives.

**Spec:** `.ulpi/design/forms-page.md`

## Global Constraints

- Do not add question types or a Prisma migration.
- Keep form questions as the editor's `{ key, label }` contract and the editor's 30-question maximum.
- Recheck authentication, form availability, and answers on the server for every submission.
- Store only the participant ID, name/Slack ID required by the existing staff reader, and their configured answers.
- Include participant answers in account export; preserve the existing erasure deletion for `FormSubmission`.
- Never push, create a PR, or post to Slack. Keep test rows out of the shared database after checks.

## Review Focus

- A form closes between render and post: the action must re-read and refuse it.
- The owner changes visible form content while a page is open: the action must refuse the stale form revision and ask for a reload.
- A participant double-clicks or posts concurrently: exactly one row is created and all other attempts report already submitted.
- Question keys contain punctuation or unusual characters: browser control IDs/names use question position, and JSON keys are created safely from the saved model.
- Form answers contain personal data: export is scoped by `personId`, and erasure still includes the model.

## File Map

- `apps/landing/lib/platform/content-data.ts`: re-export the shared editor question limit.
- `apps/landing/lib/platform/participant-forms.ts`: pure open-state and answer validation rules.
- `apps/landing/lib/platform/participant-forms.test.ts`: unit coverage for open/closed and malformed/valid answers.
- `apps/landing/lib/platform/participant-forms-data.ts`: database read including the stored open flag, revision check, per-person deduplication lock, and submission write.
- `apps/landing/lib/platform/participant-forms-data.test.ts`: isolated database tests with cleanup.
- `apps/landing/app/form/[key]/page.tsx`: signed-in focus page and initial states.
- `apps/landing/app/form/[key]/actions.ts`: authenticated server action.
- `apps/landing/app/form/[key]/ParticipantForm.tsx`: accessible client form and action states.
- `apps/landing/app/form/[key]/forms.css`: token-only feature layout.
- `apps/landing/lib/platform/privacy-data.ts` and `.test.ts`: export submissions owned by the participant.
- `apps/landing/e2e/form-page.spec.ts`: main submission flow and axe check; all created rows are removed.
- `.ulpi/design/forms-page.md` and `.ulpi/design/README.md`: scoped UI brief and index entry.

## Tasks

### Task 1: Pin pure form rules

- [x] Add failing tests for the saved open flag plus close time, complete answers, blank answers, non-text values, overlong values, malformed question sets, and extra configured-position values.
- [x] Run `bun test lib/platform/participant-forms.test.ts` from `apps/landing` and confirm failures are about missing behavior.
- [x] Implement the pure helpers and share the existing editor maximum rather than creating a second limit.
- [x] Rerun the focused test and confirm it passes.

### Task 2: Add the database seam

- [x] Add an isolated database test for unknown/closed forms, invalid answers, a reviewer-compatible pending row, repeat submission, concurrent duplicate attempts, and changed-form revision refusal.
- [x] Run the focused test and confirm expected failures.
- [x] Implement a transaction that shares a lock on the config row and takes a form/person advisory lock before checking the existing submission and creating a row.
- [x] Ensure test setup uses a unique form key and cleanup deletes the config (cascading its submissions) and any temporary person.
- [x] Rerun the test and verify only one concurrent call saves.

### Task 3: Build the page and action

- [x] Add the force-dynamic `/form/[key]` page in the participant focus frame, with signed-out, unknown, not-ready, closed, and already-submitted states.
- [x] Add a `useActionState` response form using only the shared Field, Textarea, FormErrorSummary, ActionBar, Callout, and Button primitives.
- [x] Add a server action that calls `requireWritableViewer`, reads the viewer's staff-reader identity, and delegates validation/write to the data seam.
- [x] Add token-only page layout CSS and preserve the current saved question labels/order.

### Task 4: Complete privacy coverage

- [x] Add a failing export test that checks an own-personId query for `FormSubmission` and a `formSubmissions` bundle part.
- [x] Add the export query with explicit fields and keep the existing erasure model list intact.
- [x] Run the focused privacy export and erasure tests.

### Task 5: Verify the user flow and commit

- [x] Add one E2E spec for open form → valid submission → confirmation → already-submitted on reload, including axe on the open view.
- [x] Run the E2E spec on port 3011, plus `bunx tsc --noEmit`, scoped ESLint, `bun run design-debt`, related Bun tests, and `git diff --check`.
- [x] Inspect desktop and 375px screenshots of the open form and capture validation, confirmation, already-submitted, and closed states into the task report directory.
- [x] Confirm temporary rows are removed, review the complete diff, stage explicit paths, and make one local commit.
