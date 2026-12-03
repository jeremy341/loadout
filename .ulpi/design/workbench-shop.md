# Workbench: Shop, Expeditions and Orders (stage 4 migration)

Status: implemented on branch `wb/shop`. Owner decisions D1 to D10 as in the Workbench plan; the plan sections 6.5 (surfaces), 6.6 (primitives) and 7 (Shop, Expeditions, Orders rows). Skills: none of the named skills were loaded in this run; the stage followed the plan, the design system and the existing primitives directly. Nothing here changes a price, a rule, a grant, an order state or a feature scope.

Design read: a parts counter, a mission log and a receipt file, all quiet. Items are scanned fast, so cards are flat, aligned and priced in one place and one face. The only motion is feedback.

## Scope

- Shop hub (`/dashboard/shop`), item page (`/dashboard/shop/[id]`), `ShopCard`, `ShopRails`, `ShopSearch`, `RequisitionChoice`, `shop.css`, and the section tab strip (`SectionTabs`, now a thin wrapper over `Tabs` in link mode).
- Expeditions list and detail (`/dashboard/shop/expeditions[/id]`), the Toolbelt panel, and the equip flow.
- Orders (`/dashboard/orders`), order detail, the wishlist tab inside Orders, the Save and Order controls, and `orders-live.css`.
- Not in scope: Events and Referrals, which still read a few shared `ex-*` rules. Those stay in `expeditions.css` until their own stage folds them.

## Flows and states

- Shop hub: header (title, one-line lead), tab strip (Items, Expeditions, Orders), search, tag chips, the level discount list, "Recently added" and "Within reach" rails, then the list 24 at a time. Empty, filtered-empty and nothing-affordable states use `EmptyState`. State lives in the address.
- Item card: one anatomy and one height. Photo (4:3, flat, contained), kind, name (two lines reserved), tags (one line), price row, hours of work. Availability is a `Status` only where the data says so: `Limited` when the item is flagged limited, `Locked` when a track level is needed (the words "Needs Tools LV.5" sit in plain text under the name). There is no stock figure in the data, so none is shown.
- Hover and focus: no lift. The border takes the link colour, and a direction arrow appears at the foot of the card (always visible on devices with no hover). The whole card is one link, one tab stop.
- Prices: one `OrePrice` everywhere (card, item, wishlist, order). Figures are mono and tabular; "Ore" is spoken, and the item page says it in the lines. A struck-through base price shows only when a level discount applies.
- Item page: photo, then the price column (a plain section, not a framed box): kind, name, price, hours, status words, lock callout, price lines as a `DataList`, requisition choice, quantity and Order. While ordering is off, the one primary button is "Order opens later" with `aria-disabled` and the reason beside it. Grants copy is unchanged.
- Expeditions list: search and track select as Field primitives; cards are flat with one link and the same hover rule; the state of each is a `Status` (Equipped, In progress, Ready, Locked, Done). Detail: one column, steps as a ruled list, terms as dividers.
- Equip: a Sheet (`Drawer side="responsive"`): a right panel from 700px, a bottom sheet under it. Radios for the owner's own projects in the track; a project that cannot take it says why and is disabled. Errors sit under the list. Escape, backdrop and Cancel close it and focus returns to "Equip on a project".
- Orders: a ruled list. Each order is a header bar (placed date, total, items, order number), the line summary, a stage strip (Placed, Packed, Shipped, Delivered) and one link. "Ship to" is not stored anywhere, so it is not shown. Order detail: the same header bar as a `DataList`, the stage strip, items as ruled rows. Cancelled orders show the `Cancelled` Status and no strip. The tabs Orders and Wishlist are link-mode `Tabs` with mono counts.
- Checkout: there is no checkout or confirmation page. Order is a form on the item page with a server action, and the result is announced beside the button. So there is no focus-shell move for this stage and `nav.ts` is not edited.

## Responsive

320, 390, 700, 900, 1440. Cards: two across below 700px (each about 140px at 320), three to 1279px, four above. Names clamp to two lines with `overflow-wrap: anywhere`, so the longest grant name fits at 320. The price row wraps; the mono price never truncates. The item page is one column below 900px and a sticky price column from 900px. Sheets are bottom sheets under 700px. No horizontal scroll; every target 44px.

## Accessibility

One global focus ring (not restyled). Card, rail arrows, tabs and chips are real links or buttons. Status carries a word, never only colour. Forced colours: borders use system colours. Reduced motion: the arrow fade and the sheet slide are off. The rail arrows keep their names ("Scroll Recently added left").

## Acceptance criteria

1. Every catalog item type (photo, sprite, logo, credited photo, locked, limited, discounted, no track) renders at 320 and 390px with no overflow: the shop e2e opens a sprite grant, a logo item, a credited photo, an Apple item, a locked item and the full grid at 320 and 390px.
2. Prices are mono, one component, Ore figures unchanged.
3. Limited and Locked are `Status`; no invented stock or "ship to" data.
4. No hover lift on cards; arrow on hover and focus.
5. Equip is a Sheet; keyboard and focus return covered by the expeditions spec.
6. `minimal.css` and `platform.css` lose the shop, expedition and order hunks; `expeditions.css` keeps only what Events and Referrals still read; the design-debt baseline goes down.
