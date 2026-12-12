# UI audit sweep: design brief

Owner request (9 Dec 2026): fix the problems a UI audit flagged across the site, and show before and after screenshots.

## Design read
This is a repair pass, not a redesign. Layouts, copy, colours and the cut-paper look stay as they are. The participant platform follows `docs/design/system/design-system.md` and the paper-box rules. The reviewer desk follows its own briefs (`reviewer-egg-restyle.md`, `reviewer-pixl-port.md`, `reviewer-shell-v2.md`), never the participant look.

## What counts as a defect
- Text that overlaps, breaks mid-word or is clipped, at 320px wide or at reading size 200% with larger controls.
- A control whose state cannot be told apart, a focus ring that cannot be seen, a target under 44px where the system asks for 44px.
- Content that is unreadable in one theme, or a theme switch that a screen ignores.
- Raw values where an existing token has the same value.

## What is out of scope
New features (ledger search or filters, collapsible preference groups, auto-dismissing banners, new illustrations), copy rewrites, policy changes, removing owner features (the Accessibility tab, the Docs tab, the mascot, the depth markers), and platform-wide breakpoint or z-index consolidation that moves layouts.

## States, responsive and accessibility
Every changed screen holds at 320, 375 and 1280 wide, in light and dark, at reading size 100% and 200%, with keyboard focus visible, no sideways page scroll, and no new motion. Forced-colours and stronger-contrast rules that exist today keep working.

## Acceptance
Each audit finding is marked fixed, not reproducible, or declined with a reason. `tsc`, `eslint` on changed files, `bun run design-debt` (no count rises) and the related tests pass.
