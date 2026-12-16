# The LOADOUT Fit Gate (reviewer half)

**Status:** Scoped implementation brief, 10 Dec 2026. Edited 15 Dec 2026: the participant half (Capability Statement, licence, Research Mode, the per-ship AI declaration, and the Ship and Settings flow) moved to [projects.md](projects.md), "The ship record fields". This file keeps the reviewer half only. It is a staff-stream file, so the staff branches may conflict with this edit.
**Built on this base:** the panel is `apps/landing/reviewer-dash/app/_components/FitGatePanel.tsx` (the reviewer dashboard, not `apps/landing/app`), the outcomes are in `apps/landing/lib/platform/fit-gate.ts`, and the schema is in migration `20261210130000_project_ship_record_fields_fit_gate`.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [Field Zine](../../docs/design/system/ui-theme.md), the reviewer briefs [reviewer-pixl-port.md](reviewer-pixl-port.md), [reviewer-production-data-seams.md](reviewer-production-data-seams.md) and [reviewer-evidence-real-data.md](reviewer-evidence-real-data.md). The four outcomes are `FIT_GATE_OUTCOMES` in `apps/landing/lib/platform/fit-gate.ts`.
**Surface:** Authorized reviewer ship detail.
**Audience:** Reviewers.

## Design read

Keep the reviewer experience in the existing Pixl-derived desk. The reviewer records one of the four exact outcomes in `FIT_GATE_OUTCOMES`, and the panel is distinct by its heading and position, not by a new badge, icon or colour. It uses the desk's existing `hc-*` controls. No new tokens, fonts, assets or motion.

## Flow and states

### Reviewer Stage 0: the Fit Gate panel

1. The real reviewer ship detail shows a separate LOADOUT Fit Gate panel before the existing review form.
2. The panel shows the Capability Statement, primary track, Research Mode and licence. Absent text reads "Not supplied", and a null Research Mode reads "Not marked". The AI disclosure reads as supplied, or "No declaration supplied".
3. An authorized reviewer saves exactly one current outcome: **Fits LOADOUT**, **Clarification requested**, **Partially eligible scope**, or **Not eligible for LOADOUT**.
4. Saving records the outcome and its time, plus the existing review audit event. It does not change project status, approved hours, Ore, XP or the ledger.
5. The existing review form stays available on its own until the owner decides what each outcome does to later review stages.

### Reviewer states

| State | Behaviour |
| --- | --- |
| No outcome recorded | "No fit outcome recorded" |
| Outcome saved | The saved result and a confirmation stay in the panel. A fresh page load reads the persisted result. |
| Access, scope or project changed | Refuse the action and show the existing reviewer error. |
| Refresh or back navigation | Use the server-loaded Project values. No local draft storage. |
| Stale write | Fail closed, with the existing error. |

## Components

### Fit Gate panel

- Reuse `Card`, the desk's labels, and its native select and button patterns.
- A native select offers the four exact outcome labels. The save button has a pending state. The success or error announces in a live region.
- The current outcome is shown in words.
- No note requirement, automatic clarification message, stage transition or reward calculation.
- The panel works on authorized real review records only. Sample ships are not writable.

## Responsive and accessibility

- The reviewer content wraps in the existing evidence column. Long statements and licence text break at safe points, with no page-level horizontal scroll.
- Check the panel at 375px and 320px, in both desk themes, at 200% reading size.
- Visible labels, native select and button semantics, keyboard order, focus rings, a live save result, and targets of at least 44px.
- No new motion or decorative artwork. Reduced-motion behaviour does not change.

## Pre-flight

- Identity: reuses the reviewer desk. `DESIGN.md` is unchanged.
- No nested cards, glow, gradient, decorative status marks, fake data or motion.
- State coverage: not recorded, recorded, unauthorized, stale write, and save success.

## Open policy boundaries

- The outcomes are named in `FIT_GATE_OUTCOMES`, but their effect is not defined on later review, status, eligible hours, Ore, XP or the ledger. The panel records and displays an outcome without changing any of those.
- The data model has no per-version ship-history row. The latest outcome is stored on the current Project row. Earlier outcomes are not versioned.
- The internal plan 01 (no longer in this repo) said "reviewers verify". The reviewer role is therefore the implementation authority. Which review stage or role records Stage 0 is not specified.

## Acceptance

- Reviewers see the Capability Statement, primary track, Research Mode, licence and AI disclosure on real ships, and can save the four exact outcomes.
- Saving a Fit Gate outcome does not touch project status, approved hours, Ore, XP or ledger rows.
- The result appears on refresh. Unauthorized and stale writes fail closed.
- Both desk themes, 375px, 320px, 200% reading size, accessibility and the design-debt check are reviewed.

## Implementation handoff

Staff stream. The panel is built. The rules above are the current spec. Changes belong with the reviewer briefs, once they are merged.
