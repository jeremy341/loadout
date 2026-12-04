# Shared paper controls

Status: scoped implementation brief, 3 December 2026. Binds to DESIGN.md and docs/design/system/ui-theme.md; no new palette, fonts, routes or data.

## Design read

Daily participant controls in Field Zine: unframed filter rows, quiet paper labels with a rust selection edge, and blunt button press feedback. Preserve the graphite/cream stock and pixel signage rather than introducing rounded pills or another visual system. Impact 4, fit 5, feasibility 5, performance 5, consistency risk 1. No new illustrations or sprites.

## Scope and flow

FilterGroup, segmented choices, Button/IconButton styling, the sheet boil and their owning documentation. The filter portion is revised by shop-paper-catalog.md; Shop now uses a native sort select rather than segmented links. Section tabs remain unchanged. URL filters navigate exactly as before, keep their navigation labels and aria-current, and preserve refresh/back behaviour. State-mode segmented controls remain radio groups with their existing keyboard handling. No new optional props are required.

## Components and states

- Consecutive FilterGroup rows sit closer together without an enclosing panel or left rule. Muted labels share a wrapping row with the choices rather than occupying a fixed column.
- Segmented filters use readable 16px pixel labels, no outline per option, and a bold paper fill with a rust lower edge for the current choice. Hover underlines the words. All targets remain at least 44px (52px with Larger controls). Selection never relies on colour alone; forced colours preserve an underline and the shared focus ring. Single direct filter links, including a sole link in a plain nav, get a squared two-position switch drawing without an outer box or changes to their link semantics and accessible names. Required form choices remain separate.
- Form choices use the same outlined anatomy, with the current choice filled using the existing current-item tokens. They wrap, including enlarged text.
- Primary buttons retain their theme accent. Secondary buttons use paper stock, danger keeps the error outline, and ghost stays quiet until interaction. Raised variants have a hard lower-right edge which compresses on press. Disabled controls stay opaque/readable with a dashed outline and no shadow; loading keeps the existing busy announcement and a distinct double outline. No new rendered elements or props.
- Hover/press feedback has at most the existing 120ms transform transition, disabled for reduced motion and paused motion. Forced colours use system colours and remove decorative shadows. Focus stays the global 2px outline.
- Sheet boil changes only the original 4px edge's phase: 0, 61, 134, 27, 0px at 0/25/50/75/100 percent over .56s with steps(1, end). Only the hovered outer sheet animates. Soft shadow, clipping and sheet/content position never change. Touch, reduced motion, paused motion, more contrast, strong/system contrast and forced colours stay still.

## Verification and handoff criteria

Read-only checks on the existing localhost:3001 server; do not launch/restart it or submit data. Inspect Shop, Ideas, Explore, Orders, Suggestions and Leaderboard in both themes, 1440/390/320px, 200% reading size, focus, link filters, disabled/loading and forced colours. Check the boil at rest/hover and every suppression condition, including touch emulation. Run axe on changed controls/pages, typecheck, lint, unit tests and design-debt, not build or e2e specs. Preserve names, headings, hrefs and testids; report gaps and pre-existing failures.

Implementation uses existing components/ui and platform tokens. Do not redesign section tabs, other pages, artwork or product behaviour. No glass, new gradients, generic pills or extra decoration.
