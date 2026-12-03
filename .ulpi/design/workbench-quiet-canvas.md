# Quiet canvas: no ambient koi on work screens (P0a)

Status: implemented on branch `wb/koi`. Owner decisions: D1 (the locked design system may change, with the doc updated in the same change) and D2 (ambient koi is an opt-in preference, default off). Skills: none of the UI skills were loaded for this stage; it removes a mount and adds a preference, and adds no new visuals.

## Why

Ambient koi competes for attention in the white space between task blocks. Work screens should be static; the brand may be loud in a defined place only.

## Flow and states

- Default: the platform (shell, focus frame, sign-in frame, notices) mounts no koi. No `.pf-koi` element, no canvas from the pond, and no request for `/vendor/ascii-koi/pond.js`. The page keeps its flat canvas colour, the 32px grid and the film grain (which already has its own preference).
- Opt in: Effects in the display settings has a switch, "Ambient koi", off by default. On, the existing `KoiPond` mounts and loads the engine, with the same fade under text, `aria-hidden`, no input, reduced-motion stillness, forced-colors and print hiding.
- Hide ASCII drawings: still hides the other ASCII drawings and now also forces the koi off, whatever the Ambient koi switch says. `html[data-ambient-koi]` carries the effective value.
- Migration: `ambientKoi` is a new key (`loadout-ambient-koi`) that is never derived from older keys. Anyone who had hidden ASCII, or used the old Simplify decoration choice, keeps the koi off. Anyone who had the koi by default no longer has them until they opt in. Reset display settings turns it off.
- Docs pages still never show the koi.

## Responsive and accessibility

- Nothing is added to the layout. The sidebar keeps its own panel colour; the transparent-sidebar rule now applies only while the pond's sidebar layer exists.
- The new switch uses the existing toggle (native checkbox, label and description, keyboard and focus as the other settings).

## Not done

- The static first-empty-Projects ASCII moment is skipped here. The plan allows it only if small and justified, and it needs its own art and empty-state copy; it can follow as a separate small change.
- `KoiPond` has not moved to `components/brand`; that is the later primitives work (P1a).

## Acceptance

- No koi canvas on `/dashboard/projects`, `/dashboard/settings`, `/dashboard/shop`, `/dashboard/projects/new` by default, and no engine request.
- Enabling the preference mounts the canvas and requests the engine; Hide ASCII drawings turns it off again.
- Preference defaults, persistence, reset and sync are unit-tested; the design system text matches.
