# Staff settings, compact layout

Status: built. Surface: `/reviewer/settings`. Owner asked for a clean, compact page: no oversized or stretched inputs, little text,
grouped columns and folds.

## Components

- Header: title, one "MCP access" button. No description.
- One save line (`role="status"`) under the header: saving, where it was kept, or that it failed.
- Two columns from `md`, one below: **Display** (theme as three small buttons, compact mode, then sound and confetti) and **Verdict
  form defaults** (name, notify on resubmit).
- Folds (`Details`), closed by default: Custom review macros (with count), Feature flags (owners only), Account.
- Width is capped at `max-w-3xl`. The flag reason box and the macro shortcut and name boxes are short.

## Interaction

- A switch or theme applies and saves at once; the reviewer layout is reloaded after a save so it holds the same values.
- `#review`, `#flags` and `#account` open their fold.
- A refused flag change keeps the typed reason.

## Accessibility

Native switches, buttons with `aria-pressed`, native `details`, visible focus, labelled inputs. No new motion.

## Owner changes (27 Dec 2026)

Two columns across the page: display and verdict defaults, then custom review macros (always open), feature flags and account.
