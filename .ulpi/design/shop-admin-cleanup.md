# Design brief: staff Shop cleanup

Scope: the owner-only Shop page of the real catalogue. Staff look and tokens as in [reviewer-orchard-layout.md](reviewer-orchard-layout.md) and the [design system](../../docs/design/system/design-system.md). No new feature, policy or asset. The preview without a database is unchanged.

Design read: an operator's list. An owner arrives knowing one item, or one kind of problem, and wants to change it without losing their place.

## Flow

- One list replaces the long table and the Item details cards. `/shop-detail` redirects to `/shop`, keeping `q`.
- Search by name or SKU (the item id). Filter by category, status (shown, hidden, for one builder, no price link) and stock. All live in the address.
- 25 rows a page, with "Showing 1-25 of 86 items".
- A row is one line (name, badges, price, units left). Opened, it holds stock and Show/Hide, then price and links, then "Edit item" and "Delete item".
- The sale card shows the running sale and "End sale now"; its form, "Add an item" and "Upload from CSV" are disclosures.

## States

- Saving: the button reads "Saving..." and is disabled.
- Saved: one status line stays at the top of the viewport. The address does not change, so search, filters and page stay.
- Refused: the reason sits in the form that was sent; what was typed stays.
- Stale: a price, link or stock that changed since the page was drawn is refused, with the current number and "reload".
- Empty: "No item matches." with Clear; unseeded shop keeps its empty state.

## Responsive and access

- Under 640px the row's figures drop below the name; filters wrap. No sideways scroll.
- Native `details`/`summary` for rows and disclosures, so keyboard and screen readers work without script.
- Errors use `role="alert"`, the result `role="status"`; targets are 44px on rows. No motion beyond the existing disclosure chevron, which follows reduced-motion settings.

## Done when

- Every former action and field is reachable from a row or a disclosure, for owners only.
- A save keeps the address; a refusal keeps the typed values.
- Stale price and stock writes, and a duplicate name on add, are refused and tested.

Skills: the seven named in [ui-skills.md](../../docs/development/ui-skills.md) were not in this session's skill catalogue and were not loaded.
