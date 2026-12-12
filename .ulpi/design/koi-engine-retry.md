# Ambient koi engine retry

**Status:** Implemented on the audit branch. The Field Zine design system and existing koi behavior in [`mole-record.md`](mole-record.md) remain authoritative.

## Design read

Preserve the opt-in pond as a quiet decoration behind the participant workbench. This change only restores retry after a failed script load or startup; it does not change the art, palette, count, motion, or placement.

## Surface and component

- **Surface:** participant pages when Ambient koi is enabled.
- **Component:** `components/brand/KoiPond.tsx` and its lazy script loader.
- **Purpose:** load the vendored pond engine only when opted in, then create and stop the canvas with the existing preference lifecycle.

## States and interaction

1. Ambient koi is off: no engine script request.
2. Ambient koi is enabled: one script request is shared by concurrent starts.
3. The request or engine startup fails: the pond stays absent and the failed promise is discarded.
4. A later relevant preference change retries with a fresh request.
5. A successful load still creates one pond; hiding ASCII or unmounting stops it.

## Responsive and accessibility constraints

- No changes to layout, sizing, palette, reading clearances, or interaction targets.
- The pond remains decorative, `aria-hidden`, and non-interactive.
- Existing opt-in, hidden-tab, and reduced-motion behavior remains unchanged.

## Acceptance criteria

- A failed first script request followed by a preference-triggered start creates a second request.
- Concurrent starts still share one request.
- Default-off pages still make no request.
