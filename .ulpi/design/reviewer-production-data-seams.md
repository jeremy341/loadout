# Reviewer production data seams

**Status:** Scoped implementation brief, 8 Dec 2026.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [`reviewer-pixl-port.md`](reviewer-pixl-port.md), [`reviewer-desk-staging-honesty.md`](reviewer-desk-staging-honesty.md), and [`reviewer-data-seams.md`](reviewer-data-seams.md).
**Surface:** Reviewer search, review and moderation tools, Ideas, Community Goals, Budget, and Fulfillment.
**Audience:** Authorized reviewer staff.
**Scope:** Production data provenance and honest unavailable states only. Role checks and authorization stay as they are.

## Design read

Keep the reviewer desk as its existing industrial field manual. This change makes the source of each operational record clear: live database readers remain usable, while sample-only screens and sample-backed summaries say “Not available yet” in production. No new visual identity, controls, or motion.

## Flow and states

1. Existing host and role guards run before page data is read.
2. Search returns only live Person records for owners and live review projects allowed by the viewer’s queue and evidence permissions.
3. Pages with a small live reader keep using it. Sample-only pages show the existing fixture preview only when `NODE_ENV !== "production"` or `LOADOUT_REVIEWER_SAMPLES=1`; the page labels that data with the existing `DataNote` sample label.
4. In production without the preview flag, sample-only pages render a clear “Not available yet” state without their fixture records or sample actions.
5. In-scope server actions that mutate sample-only reviewer lists refuse production writes with a visible “Not available yet” error, even if a preview flag is set. Ideas remain unavailable in production and their fixture list is not seeded there.
6. Empty or failed live readers keep their existing empty/error behavior; they do not fall back to fabricated data in production.

| Surface | Data decision |
|---|---|
| `/api/search` | Existing database readers for people and review projects; retain owner/reviewer checks and `canReadReviewEvidence`. |
| Review queue and second pass | Keep both live database queues; gate sample integrity flags and show an unavailable state when a closed preview filter was requested. The standalone fraud tab is unavailable by default in production. |
| Pay, age exceptions, erasure, budget | Fixture or undecided data only; unavailable in production unless explicitly previewing, with actions still disabled/refused. |
| Community Goals | Sample era list and progress only; preview is read-only in production, mutations are refused. |
| Ideas | Sample-only exercise; unavailable in production, including private preview, until its sample moderation actions have a production refusal boundary. |
| Bans and violations | Keep database-backed moderation rows; sample fallbacks remain preview-only and sample writes cannot succeed in production. |
| Fulfillment | Keep the live database order list. Sample totals, leaderboard, team, Ore checks, and recipient placeholders are gated; sample-only tabs say “Not available yet” when closed. |
| Navigation counts | Use the existing live queue count; the legacy sample count helper returns no count badges in production. |

## Components and interactions

- Reuse the reviewer desk’s existing `Card`, `EmptyState`, `DataNote`, and theme tokens.
- The default production state uses a semantic `Not available yet` page state. Explicit sample previews carry a visible sample label and disable their controls.
- Sample preview pages carry the existing bold “Sample data” label. Production sample mutations never show a success state.
- No new icon art, animation, route, or role is introduced.

## Responsive and accessibility constraints

- Keep current page hierarchy and table widths; state copy wraps naturally on narrow screens.
- Preserve semantic headings, visible text labels, keyboard reachability, and focus styling.
- Never communicate sample or unavailable status through colour alone.
- No new motion, SVG, or sprite assets; reduced-motion behavior is unchanged.

## Acceptance

- Production search returns no fixture people or projects and continues to enforce all existing visibility checks.
- Production-default counts and integrity results contain no fixture values.
- Every sample-only page is explicitly unavailable by default in production; local previews remain labelled.
- Server actions for sample-only mutations refuse production with a visible unavailable result.
- Live moderation and order readers remain available and role-gated.
- Tests cover production suppression, preview behavior, search visibility, count suppression, and production action refusal.
