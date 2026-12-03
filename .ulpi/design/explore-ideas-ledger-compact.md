# Explore, Ideas and Ledger: content-first controls

Status: scoped presentation pass, 3 December 2026. Binds to DESIGN.md and docs/design/system/ui-theme.md; no shared primitives, policies or data change.

## Design read

Field Zine for builders browsing work and checking Ore: paper content first, quiet utility controls, one unmistakable spendable figure. Preserve the existing pixel headings, mono reading face, graphite/cream sheets and rust figures. Retire filter sheets, stacked labelled filter rows and equal balance boxes. No new artwork, fonts, colours or motion. This is product UI; landing-page composition guidance does not apply.

## Implementation

- Explore: one unboxed wrapping GET toolbar contains the existing live search, Search button, native track select and Saved toggle/count. Search syntax help remains in a compact disclosure; pending announcements remain live. Preserve q, track, saved and cursor behavior, Clear focus, all four tracks, results, bookmark/kudos controls and empty-state actions. Keep the count for assistive announcements without a duplicate visible tally.
- Ideas: one unboxed GET toolbar with Search ideas, Search, native Sort ideas and conditional Clear search. Open/Taken/Closed become shared paper Tabs directly above the list. Preserve status, sort and q across controls, including no-script submission. Share an idea remains the sole filled action. Keep list totals as assistive announcements. Empty states retain their heading and recovery action. The detail puts its Votes section alongside the description on one sheet; Applications or Build it together stays a distinct action section below. No voting, application or share rules change.
- Ledger: one Balance sheet. You can spend and its Ore icon/value lead; Pending, Earned and Spent are smaller labelled mono figures in a definition list, with the full pending explanation beneath. Preserve all four test ids, units, values and Entries rendering/filter/pagination.

## States and access

Keep existing route loading/error/authentication states, invalid-parameter defaults, draft persistence and permission branches. Search/filter navigation is read-only and refreshable; forms have native GET fallbacks. Selects use visible selected values with retained accessible names; shared Tabs keep link semantics and keyboard support. Native disclosure exposes search syntax without another permanent hint row. Existing focus rings and 44px/52px targets remain. No new transitions. Token contrast follows ui-theme.md: muted ink at least 5.50:1 on paper, body at least 10.37:1, accent headings at least 6.61:1. Large rust figures remain on paper only.

## Responsive contract

Toolbars wrap by intrinsic width; search can occupy a full phone row without clipping. Only shared tab strips scroll internally. Ledger metrics wrap into readable labelled groups, never tiny equal boxes. Detail description precedes votes in source order and collapses naturally. Check 1440/390 in dark and light, and 320 with 200% reading size, forced colours and reduced motion. No new breakpoints.

## Acceptance and handoff

Implement with existing components/ui controls and scoped page styles, not redesigned primitives. Keep headings, link targets, action names and data-testid values. Intentional semantic changes: Filter by track becomes a combobox rather than a link navigation; Sort ideas becomes a combobox rather than link navigation. Update affected browser assertions, including no-script GET coverage, but do not execute browser specs or mutate server data. Inspect an existing idea detail and share/application form without submission. Run typecheck, lint, unit tests and design-debt; record failures outside scope separately. Take screenshots outside Git and record measured overflow, target sizing and axe findings.

Preflight design assessment: identity 4, hierarchy 4, consistency 4, accessibility 3, state coverage 3, copy 3, restraint 4, motion 4 (29/32). Browser verification is still required; these are design scores, not test results. DFII 14 (impact 4 + fit 4 + feasibility 4 + performance 4 - consistency risk 2). No new illustration or sprite task is warranted.
