# Project and ship record fields, plus the LOADOUT Fit Gate

**Status:** Scoped implementation brief, 10 Dec 2026.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [Field Zine](../../docs/design/system/ui-theme.md), [project workbench](project-workbench-page.md), [reviewer site](reviewer-pixl-port.md), [reviewer production data seams](reviewer-production-data-seams.md), [reviewer evidence](reviewer-evidence-real-data.md), and Plan 01 sections 3, 7, and 8.
**Surface:** Participant Project Settings and Ship; authorized reviewer ship detail.
**Audience:** Builders and reviewers.
**Scope:** Capability Statement, open-source licence, optional Research Mode, the per-ship AI declaration, and a distinct reviewer Fit Gate result. The new-project wizard stays as it is. Existing records may remain empty.

## Design read

Keep the participant experience in the Field Zine and the reviewer experience in the existing Pixl-derived desk. Put the builder's technical claim in plain text and let the reviewer record one of Plan 01's four exact outcomes.

**Direction:** industrial / signage, inherited from LOADOUT's locked field-manual identity. This is a product workflow, so it reuses existing controls and spacing rather than adding a new visual language.

**Design system:** Field Zine primitives for participant forms; the reviewer desk's existing `hc-*` controls for staff. No new tokens, fonts, assets, or motion.

**Signature:** the Capability Statement is shown as the project's concise technical claim, before the reviewer records a fit outcome.

**Design feasibility and impact:** impact 3, context fit 5, implementation feasibility 5, performance safety 5, consistency risk 3. DFII 15/15 because both surfaces extend existing systems and add no runtime effects.

Every screen must read as the same product if placed side by side.

## Flow and states

### Builder project details

1. The existing project Settings form adds Capability Statement, open-source licence, and an optional Research Mode switch. These fields can be saved while the project is editable.
2. The new-project flow remains unchanged. A new project starts with empty values and can be completed in Settings or while shipping.
3. The Ship page presents Capability Statement, Research Mode, and the AI declaration before the current confirmation step. Submitting saves the entered values with the existing Project row and then uses the existing ship flow.
4. The AI declaration records the checked categories, the estimate when supplied, and the description when supplied. An estimate is validated as a percentage from 0 to 100; no threshold is applied.
5. Empty new fields do not add a ship blocker in this implementation. Existing projects continue to load and can be saved with those fields empty. The plan's response-requiredness is left open.

### Reviewer Stage 0

1. The real reviewer ship detail shows a separate LOADOUT Fit Gate panel before the existing review form.
2. It shows the Capability Statement, primary track, Research Mode, and licence, using “Not supplied” for absent text and “Not marked” for a null Research Mode value. The AI disclosure is shown as supplied, or “No declaration supplied”.
3. An authorized reviewer can save exactly one current outcome: Fits LOADOUT, Clarification requested, Partially eligible scope, or Not eligible for LOADOUT.
4. Saving records the selected outcome and time, plus the existing review audit event. It does not change project status, approved hours, Ore, XP, or the ledger.
5. The existing review form remains available independently until the plan defines what each outcome does to later review stages.

### States and edge cases

| State | Behavior |
|---|---|
| Existing project with empty fields | Render empty controls or “Not supplied”; no exception and no new blocker. |
| Partially completed AI declaration | Preserve each supplied value; blank values remain empty. |
| Invalid percentage or unknown AI category | Return an inline field error; save nothing. |
| Project becomes locked during save | Keep the existing status guard; show its current error. |
| Ship submit succeeds | Store its current declaration, preserve the current route change and submission stamp. |
| Reviewer has not recorded an outcome | Show “No fit outcome recorded”. |
| Reviewer saves an outcome | Keep the saved result and confirmation in the panel; a fresh page load reads the persisted result. |
| Reviewer loses access, scope, or the project changes | Refuse the action and show the existing reviewer error. |
| Refresh or back navigation | Use the server-loaded Project values; no new local draft storage. |

## Components and interactions

### Participant fields

- Use `Field`, `Input`, `Textarea`, `Checkbox`, and `ActionBar` from `components/ui`; do not style a second set of controls.
- Capability Statement uses the Plan 01 question as its hint: “What new technical capability does this project create, expose, improve, automate, accelerate, or make easier?”
- The licence field is plain text. Do not invent a licence catalogue or silently validate against one.
- Research Mode is an optional checkbox and remains a modifier, never a fifth track.
- The AI declaration uses the exact categories in Plan 01: No AI; Research / explanation; Debugging; Autocomplete; Code generation; Asset generation; Other.
- The estimate accepts an integer percentage from 0 through 100. No AI percentage threshold is displayed or enforced. Whether the categories, estimate, or description are mandatory remains an open policy rule.
- The existing review-before-submit step summarizes the supplied declaration in text before the builder confirms.
- Errors use the field error associated with the existing form state. A successful save uses the existing saved/refresh behavior.

### Reviewer Fit Gate panel

- Reuse `Card`, the reviewer desk's labels, and its native select/button patterns.
- Keep the panel visually distinct by its heading and position, not by a new badge, icon, or color-only status.
- A native select offers the four exact outcome labels. The save button has a pending state and announces a success or error in a live region.
- Display the current outcome in words. Do not add a note requirement, automatic clarification message, stage transition, or reward calculation.
- Keep the panel available to authorized real review records only; sample ships are not writable.

## Responsive and accessibility constraints

- Participant forms remain one column and use the existing Field Zine spacing and controls.
- Reviewer content wraps naturally in the existing evidence column. Long statements and licence text break at safe points without page-level horizontal scrolling.
- Check the participant Settings and Ship pages at 375px and 320px, in light and dark themes, at 200% reading size.
- Check the reviewer panel at 375px and 320px and both desk themes.
- Keep visible labels, native checkbox/select semantics, keyboard order, focus rings, field errors, and a live save result. Targets remain at least 44px.
- No new motion or decorative artwork; reduced-motion behavior is unchanged.

## Pre-flight

- Identity lock: reuses the existing participant and reviewer systems; the global `.ulpi/design/DESIGN.md` remains unchanged.
- Anti-slop: no new cards nested inside cards, glow, gradient, decorative status marks, fake data, or motion.
- State coverage: empty, populated, partial, validation error, locked, unauthorized, save success, and concurrent-change states are listed above.
- Accessibility: native controls, visible field labels, existing focus rules, screen-reader live result, and narrow/200% checks are required.
- Layout: one-column forms and the existing reviewer evidence layout; no additional navigation or wizard step.
- Cognitive load: the current new-project step count and primary action remain unchanged; related record fields are grouped in Settings and Ship.
- Self-critique (0–4): distinctiveness 3, hierarchy 4, consistency 4, accessibility 4, state coverage 4, copy 4, restraint 4, motion motivation 4. Total 31/32; no axis is 2 or lower.

## Open policy boundaries

- Plan 01 does not say whether AI categories, estimate, or generated-work description are mandatory, or whether “No AI” excludes other categories. The form stores the supplied values without requiring or reconciling them.
- Plan 01 requires an open-source licence for accepted work but does not name accepted licences or the stage at which a value becomes mandatory. The field stores a plain-text licence name without a whitelist or ship blocker.
- Plan 01 names the Fit Gate outcomes but does not define their effect on later review, status, eligible hours, Ore, XP, or the ledger. The panel records and displays an outcome without changing any of those.
- The current data model has no per-version ship-history row. The disclosure and latest Fit Gate outcome are stored on the current Project row; earlier disclosure values are not versioned here.
- The reviewer role is the current implementation authority because Plan 01 says “reviewers verify”; whether only a particular review stage or role records Stage 0 is not further specified.

## Acceptance

- Builders can edit the project fields in Settings and supply Capability Statement, Research Mode, and an AI declaration in the Ship flow without a new wizard step.
- Server validation accepts empty legacy values, rejects malformed field types/categories and out-of-range estimates, and never enforces a percentage threshold.
- Reviewers see these fields and can save the four exact Fit Gate outcomes on real ships.
- Saving a Fit Gate outcome does not touch project status, approved hours, Ore, XP, or ledger rows.
- The result appears on refresh; unauthorized and stale writes fail closed.
- Account export includes builder-supplied project fields; account erasure removes them with their Project row.
- Both participant themes, both reviewer themes, 375px, 320px, 200% reading size, accessibility, and design-debt checks are reviewed.

## Implementation handoff

The authorized implementation sub-agent builds this spec in the current worktree. Keep the Field Zine primitives and reviewer `hc-*` components as the systems of record; do not redesign or reimplement their components.
