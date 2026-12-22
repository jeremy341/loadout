# Hardware ship requirements in project creation

**Status:** Scoped copy brief, 8 December 2026.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [Field Zine theme](../../docs/design/system/ui-theme.md), the [design system](../../docs/design/system/design-system.md), and [`redesign-phase-2-wizard.md`](redesign-phase-2-wizard.md).
**Surfaces:** Hardware note in the new project wizard and the compact project creation form.
**Audience:** Builders starting a Hardware project.

## Design read

This is a short requirements handoff inside the existing industrial field-manual wizard. Keep the current form, group, controls, spacing, focus behavior, and responsive layout. Change wording only.

## Copy

Show these Hardware requirements where the builder enters project links:

> A Hardware ship needs a BOM .csv, a .step or .stp export, a CAD source file or Onshape link, and a README image. Once the connection is available, recordings from linked Hackatime projects are shown to reviewers automatically. A journal link is an optional fallback, not a ship requirement.

Keep the existing Open Lapse link as an optional convenience for recording a build session. It does not imply a ship requirement.

## Accessibility and responsive behavior

Keep the existing semantic group label, button name, keyboard focus, and reading order. Do not add a control, state, icon, asset, motion, color, or layout change. The same requirements must remain readable in the compact form.

## Acceptance

- The wizard names the BOM, STEP export, CAD source or Onshape alternative, and README image.
- The copy says recordings from linked Hackatime projects will be shown automatically once the connection is available, and journal links are optional.
- The compact form communicates the same requirements.
- Existing wizard interaction and responsive behavior remain unchanged.