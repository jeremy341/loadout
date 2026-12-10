# Pilot admission state

**Status:** scoped UI brief for the admission gate. This adds a status message to existing account and action feedback; it does not add a page, control, or visual treatment.

## Design read

Reading this as a participant account state for young technical builders, using the existing Field Zine account row and action error surfaces. Keep the information plain, readable, and consistent with the engineering field manual.

## Purpose and flow

A signed-in person who is outside a required pilot cohort should understand why participant changes are unavailable while retaining access to their own account page and sign-out.

- When `LOADOUT_ADMISSION_REQUIRED` is off, preserve the current eligibility status and existing action behavior.
- When the gate is on and the account is verified and included by any configured cohort list, show the existing eligible state and allow participant writes.
- When the gate is on and either check fails, show **Not admitted yet** in the Account eligibility row and return that same state from participant write actions.
- Account reads and sign-out remain available in every state.

## Components and states

Use the existing `DataRow` labelled “Eligibility” in Settings. Use existing server-action error messages for attempted writes. Do not add a banner, badge, icon, new route, or extra explanation that implies an appeal process exists.

The state is text, never color alone. The visible message must include “not admitted yet” and explain that participant changes are unavailable until admission is confirmed. Eligible and gate-off copy remains owned by the current eligibility message.

## Responsive and accessibility constraints

Keep the current account layout and component classes. Let the existing row wrap naturally at narrow widths and enlarged text sizes. Preserve semantic label/value markup, reading order, and all existing keyboard and focus behavior. No interaction or motion is added.

## Acceptance criteria

- The account page explains the denied state using the existing eligibility row.
- A denied action surfaces the same plain-language state.
- No new navigation, visual tokens, animation, icon, or asset is introduced.
- Existing Field Zine styles and text contrast remain in use.
