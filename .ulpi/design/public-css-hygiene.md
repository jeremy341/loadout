# Public CSS hygiene

**Status:** Implemented on the audit branch. The current [design system](../../docs/design/system/design-system.md) remains the visual authority.

## Design read

Keep the public homepage and Docs in LOADOUT's existing industrial field-manual identity. This cleanup removes only declarations that do not affect the computed result; it does not change spacing, type, color, motion, responsive states, or accessibility behavior.

## Surface and components

- **Surface:** homepage, public Docs, accessibility controls, and the 404/cave-in presentation.
- **Files:** root CSS files, especially `app/home.css` and `app/accessibility.css`.
- **Purpose:** reduce repeated CSS while preserving the cascade that currently determines the rendered result.

## Interaction, responsive, and accessibility constraints

- Preserve the final responsive rule for each affected property.
- Preserve reduced-motion and forced-colors behavior.
- Do not remove a repeated declaration when an intervening rule changes the same property and the later declaration restores it.
- No interaction, layout, or content changes.

## Acceptance criteria

- Exact duplicate rule blocks decrease in a selector-and-media-aware scan.
- Removed rules are shadowed or repeated without an intervening cascade change.
- Focused UI tests, design-debt, typecheck, lint, and production build pass.
