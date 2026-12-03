# Projects: content first

Status: scoped presentation pass, 3 December 2026. Applies only to the Projects list and owner project page, including its existing tabs.

## Design read

Field Zine for builders returning to their work: title and status first, one next action, then the working tabs. Bind to DESIGN.md and docs/design/system/ui-theme.md. Preserve pixel headings, mono reading type, paper sheets and track ink. No new assets, fonts, tokens or motion. The latest task supersedes the older list-stat-row and cover-initial recipes within these two pages only; the shared theme files remain untouched.

## Composition

- List: heading, existing invitations if any, project grid, existing creation tile and paging. Remove redundant status counters and their loading placeholders. Keep card titles, status, descriptions, hours, links and accessible descriptions. Use the existing track drawing without the initial; make desktop covers shallower and track names use track ink.
- Project: unboxed title, status/track metadata and description, then one unboxed Next step group. Remove the Recommended action callout and repeated status link. Keep the journal action and contextual tab link, without repeating See where it stands.
- Keep Project progress as a compact unboxed sequence before the tabs. Bring Journal, Ship, Toolbelt and Settings above supporting statistics, requirements, collaborator summary, level and links. Group those supporting facts on one sheet rather than separate boxes, with smaller mono values.
- Existing tab contents and actions are preserved. The current tab still owns its primary action; other actions remain secondary. Existing server authorization and data derivation remain unchanged.

## States and interactions

Keep empty projects, paging, invitations, no description, unknown track, no cover, uploads disabled, all status-dependent journal/Ship states, created notice, locked settings, form validation, pending/success/error feedback and deletion confirmation. Existing query parameters, history behavior, tab keyboard navigation, link targets and test ids stay intact. Refresh and session-expiry handling are unchanged. No form submission or mutation is needed for visual verification.

## Responsive and accessibility

One column on phones; use only existing 560/640/700/900/1100 breakpoints. Supporting groups collapse at small widths and enlarged reading sizes. Preserve semantic heading levels and names; Recommended action is intentionally removed as redundant. Keep 44px controls, visible focus, reduced motion, forced colours and both theme tokens. Track name accompanies track colour. No overflow at 320px and 200% reading size. Decorative letters are omitted at the page call sites, not by changing shared cover art.

## Acceptance and verification

- No list status-counter strip or placeholder initials.
- Project identity, current status, description, next action, progress and section navigation precede supporting facts.
- No nested Next step callout; all controls and destinations remain reachable.
- Update only project-specific browser expectations for intentional anatomy changes; do not execute browser specs.
- Read-only checks of all four tabs, keyboard navigation, 320/390/700/900/1440 widths, dark/light, 200% reading size, axe, screenshots. Run typecheck, lint, unit tests and design-debt, attributing unrelated concurrent failures accurately.

Preflight: existing identity retained; no added motion/assets; no invented data or claims; one primary action per active view. Engineering scope is page markup and page-scoped CSS only, using the existing component library unchanged.
