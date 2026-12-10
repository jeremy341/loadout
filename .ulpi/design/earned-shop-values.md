# Earned shop values

Status: scoped data-binding change; no visual redesign.

## Surface and purpose

The Shop hub, item page, wishlist, and development-only fixture order views must show values derived from the signed-in builder's persisted progress. The current Shop prototype values are not a person's earned progress.

## Data and states

- Track prices and level locks use the builder's approved project minutes, excluding banned projects. Pending journal time does not count.
- Field Requisition availability is earned from the same approved track hours and reduced by active recorded uses. Uses on cancelled orders do not count as spent.
- Shop affordability and the Within reach rail use the existing spendable Ore balance. Pending Ore is not spendable.
- Zero earned hours, zero available Ore, and no available requisitions remain valid states; the existing text, components, and empty states handle them.
- Repricing a wishlist is expected because wishlist prices are not locked. A real placed order keeps its stored paid prices. Development-only sample order lines may continue to use the current catalog price for the viewer's actual progress.
- Ordering remains closed while the existing `shop-ordering` flag is off. This work does not change order submission, fulfillment, or price policy.

## Presentation, interaction and responsive behavior

Keep the current Shop and Orders structure, components, typography, tokens, responsive layout, and wording. Change only values and eligibility determined by their data. Existing search, filters, item links, requisition query selection, and closed-order behavior stay as they are.

## Accessibility and acceptance

No new controls or semantics are introduced. Existing names, labels, descriptions, status announcements and focus behavior remain unchanged. Run the existing axe checks for the Shop hub and item page at mobile and desktop sizes. Verify that list, detail and wishlist prices use the same progress, that pending Ore is excluded from affordability, and that real historical order prices are never recalculated.
