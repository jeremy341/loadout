# Impersonation safety banner

## Status and scope

Scoped UI contract for staff impersonation on the participant platform. The capability is off unless `LOADOUT_IMPERSONATION_ENABLED=1`; the banner appears only for a valid, active impersonation. This brief does not change participant policy or add screens.

## Design read

Keep the existing industrial field-manual warning treatment. The participant dashboard uses the Field Zine design system; use its semantic warning/error tokens and type roles without introducing a new palette, icon, asset, or motion.

## User flow and states

- **Normal session:** no impersonation banner.
- **Active impersonation:** every participant dashboard layout shows a sticky banner naming the subject and the staff actor. It stays visible after navigation and refresh.
- **Read-only default:** the banner says `READ ONLY` while writes are disabled. If the explicit write flag is enabled, it says `WRITES ENABLED`.
- **End:** the native button ends the impersonation and returns to the staff view.
- **Expired, revoked, banned, erased, or disabled:** the request is not treated as impersonated; no active banner is shown.

## Component and interaction

Retain the server-rendered `ImpersonationBanner` mounted in both the shell and focus layouts. Use a semantic status region and a native submit button. The banner may wrap on narrow screens; it must not cover page content or change document scrolling. No animation is needed for a persistent security state.

## Accessibility

- Keep both identities in visible text and expose the state through `role="status"` with a polite live announcement.
- Keep the end action keyboard reachable with the platform focus treatment.
- Preserve readable contrast in both platform themes and at larger text/control settings.
- Do not rely on color alone to communicate impersonation or write access.

## Acceptance criteria

- Both participant layout variants mount the banner.
- A valid impersonation visibly names the subject and staff actor and shows the effective write state.
- The banner remains sticky, wraps without clipping on narrow widths, and exposes a keyboard-operable end action.
- Invalid or inactive impersonation credentials never produce the banner.
- No participant layout, copy, navigation, or design tokens change beyond this safety state.

## Build handoff

Implement this contract in the existing participant platform using the current design system. Keep authentication, authorization, write enforcement, and banner visibility derived from server-validated state.
