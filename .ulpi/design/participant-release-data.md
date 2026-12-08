# Participant release data honesty

**Status:** scoped implementation brief, 8 December 2026. This brief changes data states and labels on existing participant pages. It does not change policy values or the page layouts.

## Design read

Maintenance of signed-in participant profile, track, Community, Shop, and wishlist surfaces for builders. Keep the current Field Zine language and make the source and status of each displayed value plain.

## Direction and design system

- **Direction:** Field Zine product UI, with evidence-first data labels.
- **Design system:** follow [the locked Field Zine theme](../../docs/design/system/ui-theme.md), the [design system](../../docs/design/system/design-system.md), and the current Shop and Community records. Do not edit the project-wide `DESIGN.md` or introduce new tokens.
- **DFII:** impact 4, context fit 5, feasibility 5, performance safety 5, consistency risk 1; score 13.
- **Recognition anchor:** keep the existing hand-cut paper sheets, pixel headings, and mono figures. No new illustration or decorative motif.
- **Restraint:** preserve existing page order, navigation, controls, breakpoints, and motion. No animation, SVG, or sprite work is needed.

## Approaches

- **Chosen:** use the existing approved-project and ledger readers for participant values; return zero when no approved-time rows exist; gate the existing Community fixtures to non-production or the explicit preview flag and label them. This satisfies the request while keeping a labelled local preview.
- **Rejected:** retain the current fixtures in production and add a disclaimer. That still presents fabricated values in a real-data position.
- **Rejected:** delete all Community fixtures. That would remove the non-production preview the request explicitly keeps.

## Surfaces and states

### Profile and Track pages

- Read approved project minutes through the existing per-person project reader. Derive levels and Track XP from those approved minutes using the existing rules. Read Ore from the existing ledger balance reader.
- With no approved-time rows, show `LV.0`, `0 h approved`, `0 XP`, and `Not started`. There is no pending-hours reader for these surfaces, so do not imply pending time.
- Keep public profile visibility rules as they are; shown values must belong to that profile's Person.

### Community Era and Show & Tell

- In production, show an honest empty state: `Coming soon. There is no live Era yet.` Do not show fixture Era points, thresholds, contribution handles, or Show & Tell sessions.
- Keep the current fixtures available outside production, or when `NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW=1` is explicitly set. Put a visible `Sample preview` label next to each preview surface, including a direct Show & Tell session page.
- Keep database-backed team events, news, goals, and leaderboard behavior unchanged.

### Shop and wishlist

- Read approved track hours from the signed-in Person's approved-time rows and Ore from their ledger. Use zero approved hours when no rows exist.
- Put a visible `Provisional` callout on catalog and item pages, and on the wishlist where catalog prices appear. State that prices, level gates, availability, stock, and fulfilment are not confirmed.
- Preserve the existing `shop-ordering` feature flag. The server action must refuse before placing an order when the flag is off.

## Responsive and accessible behavior

- Preserve current layout and responsive behavior at phone and desktop widths.
- Use existing `Callout` and `EmptyState` primitives. Keep explanatory copy visible in text and do not rely on color alone.
- Keep semantic headings and existing keyboard behavior. New page-load callouts are not live announcements. Add no motion; existing reduced-motion behavior remains unchanged.

## Acceptance criteria

- Production profile, track, and shop data contain no sample hours, levels, XP, or Ore.
- Production Community pages contain no Era or Show & Tell fixtures unless the explicit preview flag is on, and each enabled preview is visibly labeled.
- Every displayed Shop catalog price and eligibility calculation uses the viewer's real approved hours; the values are visibly provisional.
- An order action cannot call the order writer while `shop-ordering` is off.
- Existing tracks remain Tools, Systems, Compute, and Hardware. Originality, Technical Depth, Execution, and Documentation remain the quality dimensions; Research Mode remains a modifier.

## Handoff

Implement in the assigned participant files. Add behavior tests before production code. Run the focused unit tests, landing lint/typecheck/deadcode/unit checks, and design-debt check where feasible. Browser, viewport, and axe evidence require an available database-backed preview and should be reported only if actually run.
