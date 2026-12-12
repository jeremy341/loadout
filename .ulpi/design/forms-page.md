# Participant forms at `/form/[key]`

**Status:** Implemented locally on `feat/forms`; owner review pending, 9 December 2026. This page uses the current participant design system; it does not change the locked identity.

## Design read

An owner-authored form is a focused response sheet. The participant should read the owner's title and description, answer the saved questions in order, and get a clear result after sending.

**Direction:** Editorial / magazine, resolved through the participant Field Zine focus frame and paper surface. The ordered questions and generous text fields carry the hierarchy. No decorative art, new palette, or motion is needed.

## Intent and boundaries

- A signed-in participant can open a form linked from the existing reviewer editor at `/form/{key}`.
- The saved editor contract stays `{ key, label }`; each question is a required free-text response.
- Responses use the existing `FormSubmission` model and JSON shape that the reviewer reader already maps: `answers`, `name`, `slack_id`, and `status: "pending"`.
- A person can submit once per form. The server serializes concurrent attempts and reports the existing submission state on repeats.
- Do not add question types, migrations, public form discovery, editing, or a new staff workflow.
- Responses are personal data. Include a person's submissions in their account export; existing erasure already removes their `FormSubmission` rows.

## Approaches considered

1. **Standalone participant focus page with a server action (chosen).** Keeps the existing `/form/{key}` link, uses the current focus frame and shared form controls, and rechecks the saved form and signed-in participant on every write.
2. **Place the page inside the dashboard shell.** Adds navigation around a focused task and would change the URL the reviewer editor already advertises.
3. **Submit through a new public API route.** Adds another client/server boundary for a form that can use the site's server-action pattern.

The focused page and server action fit the current route, design system, and data model with no schema change.

## Flow and states

1. Open `/form/{key}`. Read the signed-in viewer before looking up the form. A signed-out visitor sees the existing sign-in destination without form details.
2. Look up the exact saved key. Unknown keys return the normal 404. The page respects both `FormConfig.open` and `closeAt`.
3. If this participant already submitted, show an already-received state. If submissions are closed, show a closed state. If the owner has not saved valid questions yet, show a not-ready state.
4. On an open form, render the saved description and question labels in order. All questions are required textareas, limited to 4,000 characters each.
5. On submit, authenticate again, reject impersonation writes when the platform does, reload the current configuration, validate every answer server-side, and create one pending submission.
6. Show inline errors and an error summary after validation failure. Disable the submit action while pending. A successful response shows confirmation; refresh or a repeated/concurrent request shows already submitted.
7. If the form closes while open, the write returns closed. If the visible form content changes, it returns a reload message rather than attaching old answers to new question wording.

## Component and interaction contract

- `FocusFrame` provides the no-sidebar task frame and accessibility control. Keep the existing impersonation warning visible.
- `PageHeader` carries the form title. Render the full owner description below it so long descriptions are not clipped to the short page-lead role.
- Use shared `Field` and `Textarea` for labels, required semantics, IDs, field errors, and token styling. Field names and IDs are based on question position; owner-authored keys remain data only.
- Use `FormErrorSummary` on validation failure, `ActionBar` with one primary send button, and shared `Callout`/`Button` for result and sign-in states.
- Keep one column at every width. Fields fill the focus frame; the action bar follows the last answer and stacks on narrow screens. No horizontal scrolling at 375px.
- Native keyboard interaction and shared visible focus are required. No custom animation is introduced; pending, success, and error states use text and semantic roles.

## Accessibility and acceptance

- Every answer has a visible label, native required state, and an associated inline error.
- The summary receives focus after a failed submit and links to the affected answers. Confirmation and already-submitted states are announced as status content.
- The pending action exposes its busy state and cannot submit twice from the same control.
- Verify signed-out, open, validation, confirmation, already-submitted, closed, and unknown-key behavior; run axe on the open page and inspect desktop and 375px layouts.
- Verify concurrent duplicates create exactly one row, and the staff reader sees the stored answers and pending status.
- Verify account export includes the participant's own answers and the existing erasure model list still includes `FormSubmission`.
- Preserve the current schema; no migration is needed.

## Design pre-flight

- Identity lock: shared Field Zine tokens and primitives only; 0 new color, font, breakpoint, or motion values.
- Anti-slop: no stock art, gradients, nested cards, decorative counters, or filler copy.
- State coverage: signed-out, unavailable, unknown, not-ready, open, pending, invalid, saved, already submitted, and closed are specified.
- Accessibility: labels, required controls, visible focus, linked errors, busy and status semantics; no motion to reduce.
- Scores (0–4): distinctiveness 3; hierarchy 4; consistency 4; accessibility 4; state coverage 4; copy 4; restraint 4; motion motivation 4. Total 31/32. The signature is the ordered owner-authored questions presented as a single focused response sheet.
