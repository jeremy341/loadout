# Expeditions, Orders and Custom Orders layout

**Status:** 27 Dec 2026. Layout only: paper sheets, torn edges, colours, faces, sprites, tokens and the sidebar stay as they are.

**Design read.** A signed-in builder checking what to do next or where a parcel is. Each page has one main thing; only that is paper. Everything else sits on the page with rules between.

## Pages

- **Expeditions.** The expedition under way is one sheet with its whole route of steps. The rest are ruled rows: track and state, name and summary, next step, meter and facts. A search, a track filter or a later page has no lead. Order, paging and filters are unchanged.
- **Expedition page.** Header on the page. The steps are the one sheet; reward, prerequisites and what to send in are a ruled column beside it.
- **Orders.** "On the way" holds a sheet with a rail for each open order. "Past orders" holds delivered and cancelled orders as ruled rows without a rail; the rail stays on the order's page.
- **Wishlist.** Ruled rows: picture and name, price, Remove.
- **Order page.** Facts are one ruled line. The progress rail is the one sheet; delivery and items follow under rules.
- **Custom Orders.** The request form is the sheet; requests are ruled rows. On one request the item is the page title, the current quote is the sheet, then delivery, your request and history.

## States and accessibility

Sample data is named in one line (PageNote): expeditions always, orders and the wishlist when local fixtures stand in, the order page for a fixture order. Provisional wording stays. One `h1`, headed regions, the lead's route is a named list with the next step marked `aria-current` and "done" in words. Links keep 44px targets; rows stay one link. One column on phones and at 150% and 200% reading size. No new motion.

## Acceptance

No sideways scroll and no axe WCAG 2.2 AA violations at 1440 and 390, dark and light. Design debt does not rise.
