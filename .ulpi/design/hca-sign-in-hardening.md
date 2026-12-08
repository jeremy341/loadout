# Hack Club Auth sign-in hardening

**Date:** 8 December 2026  
**Status:** Scoped implementation brief. It records the authorized sign-in configuration states; it does not approve provider registration, scopes, claims, or participant policy.

## Design read

An industrial field-manual sign-in gate for builders. The bet is to make availability obvious with one plain status block and keep the existing sign-in task in focus.

**Direction:** Technical / utilitarian, bound to the existing LOADOUT participant focus page and design system. No new palette, type, spacing, shape, motion, icon, or asset is introduced.  
**Signature:** The existing LOADOUT wordmark above one centered sign-in action.  
**Identity lock:** Every screen must read as the same product if placed side by side.

## User and goal

**Audience:** A visitor who needs an account to enter the participant platform.  
**Goal:** Start Hack Club Auth only when the server has the required HCA configuration and database setting.  
**Surface:** `/dashboard/sign-in`, outside the signed-in shell.

## Flow and states

1. A visitor opens `/dashboard/sign-in`.
2. If the optional platform password gate is locked, show its existing password form.
3. If the gate is open and HCA plus the database are configured, show the existing primary link to `/api/auth/hackclub/start`.
4. If required HCA configuration or `DATABASE_URL` is missing or invalid, show a `ConnectionPlaceholder` with status **Not configured**, a short explanation, and the disabled sign-in button. Do not start a provider request.
5. OAuth callback failures return only a fixed error code when a configured site origin is available. If production has no safe configured origin, return a generic 503 instead of trusting the request host. The page maps known codes to the existing plain `Callout`; unknown values render no message.
6. On success, the callback creates the session and redirects to `/dashboard`.

| State | Visible result | Recovery |
|---|---|---|
| Gate locked | Access password field and Continue | Enter the shared password |
| HCA and DB ready | One primary Hack Club Auth link | Continue to provider |
| Missing or invalid setup | Not configured placeholder and disabled action | Deployment owner configures the named values |
| Provider denial or callback error | Fixed, plain error Callout | Start sign-in again |
| Successful callback | Redirect to dashboard | Normal session flow |

The callback must never display or log provider descriptions, authorization codes, tokens, secrets, or raw exception messages.

## Components and interaction

- Keep `SignInFrame`, its wordmark, the existing password `Field`, `Input`, `Button`, and `Callout`.
- Keep `ConnectionPlaceholder` as the honest configuration block. It does not own service behavior; the caller disables the action.
- Use one primary action per state. The configured state remains a plain anchor because its endpoint redirects to the external provider.
- Do not add a return URL, new enrollment path, eligibility statement, or age-policy copy.
- Keep visible text short and factual. Do not show environment variable values or provider error text.

## Responsive and accessibility behavior

- Preserve the current sign-in frame from 320px through desktop widths. Keep the existing centered content column and prevent horizontal scrolling.
- Preserve the skip link and main landmark. Keep native form controls and browser keyboard behavior.
- The unavailable action remains a native disabled button. The status group retains its accessible name; callback failures remain in the existing live error Callout.
- Use existing theme tokens and focus treatment. There is no added animation, so no new reduced-motion behavior is needed.
- Contrast and target sizes remain those of the current LOADOUT primitives; no new colors or controls are introduced.

## Acceptance criteria

- Missing client ID, secret, valid callback URI, scopes, or database configuration never offers an active provider link.
- A configured sign-in starts only with the statically configured exact callback URI; request parameters cannot change it.
- Callback failures expose no credential, token, or code in a URL or rendered message; without a safe production origin, return generic 503 text rather than redirecting to a request-controlled host.
- The existing sign-in frame and behavior pass the page's keyboard and axe checks at mobile and desktop widths.
- No age, eligibility, or identity policy changes are made.

## Pre-flight

- Identity and component system: existing LOADOUT platform focus frame and shared primitives; no off-system values.
- Anti-slop: no new layout pattern, visual decoration, or copy flourish. The page remains recognizable by the LOADOUT wordmark and its single task.
- State coverage: gate, configured, unavailable, callback error, and success states are specified. Refresh restarts from the sign-in entry; OAuth uses only short-lived HttpOnly cookies and does not add localStorage or sessionStorage state.
- Accessibility: native controls, focus order, skip link, accessible status group, and live error Callout are retained.
- Motion/assets: none added; SVG, sprite, and animation work is not applicable.
- Single-screen layout and one action per state are intentional; multi-section layout checks do not apply.
- Self-critique (0–4): distinctiveness 3, hierarchy 4, system consistency 4, accessibility 4, state coverage 4, copy 4, restraint 4, motion motivation 4. **Total: 31/32.** The existing signature is preserved rather than inventing decoration for an operational state.

## Implementation handoff

Implement this brief in the existing Next.js App Router sign-in page and its current primitives. Build on the LOADOUT design system with its locked tokens; do not redesign or recreate shared components. Keep the work within the HCA hardening package and leave eligibility and age policy unchanged.
