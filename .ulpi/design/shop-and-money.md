# Shop and money

**Status:** Area brief, 15 Dec 2026. Written from the code on this base. Where a dated brief disagreed with the code, the code won. Replaces nine dated briefs (removed; see git history). The [design system](../../docs/design/system/design-system.md) section "Shop, Expeditions and Orders" and the [Field Zine theme](../../docs/design/system/ui-theme.md) remain the visual authority.
**28 Dec 2026:** the look of the item page, Expeditions, Orders, Custom Orders and the Ledger follows [orders-money-plates.md](orders-money-plates.md).
**Binds to:** [DESIGN.md](DESIGN.md), [prize-record.md](prize-record.md) (working prices), [community.md](community.md) (Events and Show & Tell), and the [Custom Orders docs](../../content/docs/custom-orders.md).
**Code:** pages under `apps/landing/app/(platform)/dashboard/(shell)/`, shared parts in `apps/landing/app/_components/platform/`, rules in `apps/landing/lib/platform/`.

## 1. Routes

| Surface | Route | Code |
| --- | --- | --- |
| Shop hub | `/dashboard/shop` | `shop/(list)/page.tsx` |
| Item | `/dashboard/shop/[id]` | `shop/[id]/page.tsx`, `shop/[id]/actions.ts` |
| Expeditions | `/dashboard/shop/expeditions`, `/[id]` | `shop/expeditions/`. `/dashboard/expeditions` is a permanent redirect (`expeditions/page.tsx`). |
| Orders | `/dashboard/orders`, `/[id]` | `orders/` |
| Custom Orders | `/dashboard/custom-orders`, `/[id]` | `custom-orders/`. Reviewer: `/reviewer/custom-orders` |
| Ledger | `/dashboard/ledger` | `ledger/page.tsx` |
| Referrals | `/dashboard/referrals` | `referrals/page.tsx` |
| Events | `/dashboard/community/events` | Owned by [community.md](community.md) |

The shop takes no requests and has no voting.

## 2. Money rules everywhere

- One price component, `OrePrice`, on every card, item, wishlist row, order and quote. Figures are mono and tabular, and "Ore" is spoken. A struck-through base price shows only when a level discount applies.
- Ore prices are the same for every builder. Each item names its track or General.
- The best related track's discount applies. Discounts are never summed.
- A Requisition note appears only where the person is eligible (`RequisitionChoice.tsx`). The Requisition rules are an owner decision; see [README.md](README.md).
- Ore is earned at 10 Ore per approved hour (`lib/platform/review-rules.ts`). The rate is [owner: confirm].
- Working prices are provisional until the shop opens. Every screen that shows a draft value says so with a visible callout: "Provisional", "Sample preview" or "Staging". Keep those callouts.

### The ordering switch

- Ordering is closed unless the `shop-ordering` row in the feature-flag table is on. The owner switches it on the Flags page (`lib/platform/shop-ordering.ts`). No row, or a failed read, means closed. A failed read is logged, so an outage is not mistaken for a closed shop.
- Production never shows fixture orders. Development shows them so local screens are not empty.
- While closed, the item page's one primary button reads **"Order opens later"**, is `aria-disabled`, and has its reason beside it: "Ordering opens in a later release. This is a proposed item at a draft price." The order action answers "Ordering opens later."
- The wishlist does not wait for the switch. A save reserves no stock and locks no price.
- "Cancel order" appears only while an order is placed and the flag is on.

## 3. Shop hub

Top to bottom (`shop/(list)/page.tsx`, `ShopSearch.tsx`):

1. Heading "Shop" and one line: "Parts, grants and gear, priced in Ore."
2. **Find line.** A "Find" box, a quiet Search button, Sort (Featured, Price low, Price high; `SHOP_SORTS` in `lib/platform/shop.ts`), an "Affordable only" toggle, and "Saved N" linking to the wishlist. One row at 1440.
3. **Level discount.** One quiet line with the four track discounts as links. Names are muted and figures take the track ink. Two rows of two on a phone, each link 44px tall.
4. Tag tabs.
5. **"Recently added"** and **"Within reach"** rails (the second shows what the balance covers), then **"All items"** with its count on the heading line.
6. Items come a page at a time, with "Show more" (a link, not infinite scroll).

Grid columns (`shopGridColumns`): three from 700px up, two below (three at most, so photos have room; owner, 28 December 2026).

**Card anatomy (one height).** Photo at 4:3, flat and contained. Kind, then the name (two lines reserved), then tags on one line, then the price row, then hours of work. Availability is a `Status`: "Limited" when the item is flagged limited, and a level lock in plain text under the name when a track level is needed. The data has no stock figure, so none is shown.

**Hover and focus.** No lift. The border takes the link colour and a direction arrow appears at the foot of the card, always visible without hover. The whole card is one link, one tab stop. The wishlist control sits under the card link, never inside it.

**Filters live in the address** (search, sort, tag, page), so a filtered view can be shared.

**Empty states** use `EmptyState` with the empty ore cart (`ore-cart.png`): "Nothing you can afford yet", with "Show everything"; and "No items match", with "Clear the filters".

## 4. Wishlist

`ShopWishlist.tsx`, `shop-wishlist-state.ts`, and `toggleSaveAction` in `shop/[id]/actions.ts`.

| State | Words | Star | Press |
| --- | --- | --- | --- |
| Not saved | Save to wishlist | outline | saves at once |
| Saved | Remove from wishlist | filled | starts the undo time |
| Just removed | "Removed." and an Undo button | outline | keeps the item saved; nothing is sent |
| Sending | the target words | target | ignored, `aria-disabled`, focus stays |
| Failed | the old words, one error sentence under the button | old | try again |

- The undo time is 6 seconds (`WISHLIST_UNDO_MS`). The removal is sent when it ends, or at once if the person leaves the page inside the app. Closing or reloading inside the time keeps the item saved.
- Accessible names add the item: "Save to wishlist: {name}", "Remove from wishlist: {name}", "Undo removing {name}". The visible words come first.
- The words carry the state, so there is no `aria-pressed`.
- It is the same element through save, remove and undo, so keyboard focus never drops.
- Two cards for one item always show the same state. One polite live region per page speaks results. It has no `status` role, so the item count stays the page's one status.
- On cards the control is a text button: a 12px star and words, no box, no shadow, 44px tall (52px with Larger controls). On the item page it is a boxed secondary under the primary button.

## 5. Item page

`shop/[id]/page.tsx`.

- Crumb row: "Back to Shop".
- **Price column** (a plain section, not a framed box): kind, name, the Ore price, "That is about N approved hours of work.", status words, the lock callout for a locked item, the price lines as a list (base price, level discount, you pay), the Requisition choice, quantity and the order button.
- "How prices are worked out" sits beside the price and links to the explanation.
- Grant copy is unchanged.
- Two columns from 900px, with the price column sticky. One column below. Sheets are bottom sheets below 700px.

### Price changed before the order landed

The order is placed only at the total the buyer confirmed. A price edit or a sale ending between the two is refused, never charged.

- The confirm step posts its total with the order (a hidden `expectedTotal` field).
- The refusal uses the form's existing "Not ordered" error callout and live region: "The price changed while you were on this page. This order now costs N Ore. Check it and place it again." No new component, colour, motion or art.
- The page's data is refreshed with the refusal, so the price column and the open summary show the new total. The buyer stays on the confirm step with their quantity and note, and "Place order" now confirms that total.
- A post without a readable total is refused with "Refresh and try again."

## 6. Expeditions

`shop/expeditions/`, `lib/platform/expeditions.ts`, `_components/platform/expeditions/`.

- **Status is derived, not stored.** The rules live in `expeditions/mission-status.ts`. Read that file before changing a status word.
- **Board.** Filter chips for track and status (plain links, `?track=&status=`), a count, then the expeditions in status groups: In progress, Available, Locked behind a prerequisite, Done. Empty groups are left out. Each row shows the track tag, the name, one line, "N of M steps" with a meter. A locked row names the expedition that opens it. The name is the only link and covers the row.
- **Detail** (`shop/expeditions/[id]/page.tsx`). A header, then numbered steps with the next one flagged (none flagged while locked), then a side column for prerequisites, reward and submission. An unknown id is a 404. Progress is a small sample map, and the page carries a "Sample preview" callout.
- **Equip.** A sheet with a radio for each of the person's own projects in the track. A project that cannot take the expedition says why and is disabled. Escape, the backdrop and Cancel close it, and focus returns to the trigger.
- Rows stack on phones.

## 7. Orders

`orders/`, `_components/platform/expeditions/OrderRail.tsx`, `OrderRow.tsx`.

- **Tabs** Orders and Wishlist, through `?tab=`. Plain links. An unknown value shows Orders.
- **Order row.** The first item's picture, the order number, the items, a four-cell stage strip with its word, and the Ore total. No ship-to address is stored or shown.
- **Order detail.** A header bar, the order rail, a next-step sentence (no delivery time is promised), and the items.
- The order page does not check out. There is no checkout page: Order is a form on the item page, with a server action, and the result is announced beside the button.

### The order rail

Two parts. The **picture row** (`aria-hidden`) shows the track, the end of line, the cart and, by state, a set-down parcel or a barrier. The **text row** is an ordered list of the stages (Placed, Packed, Shipped, Delivered) in four equal columns, and it carries the whole meaning on its own.

- A done stage has a small pixel tick. A skipped one has a dash. A cancelled one has a cross. The current stage is bold in the rust ink (peach in dark mode). A future stage is muted. Marks differ by shape and weight, not colour alone.
- The current and cancelled stages carry `aria-current="step"`.
- Art: pixel sprites in `public/loadout/sprites/`, made by `assets/editable/icons/build-rail-sprites.py`, in the five house colours, shown with `PixelSprite`.

| State | Data | Picture | Text |
| --- | --- | --- | --- |
| Placed, packed, shipped | `status` | Loaded cart on that stage; gold rail behind it, steel ahead | Earlier stages ticked, this one current, later ones muted |
| Delivered | `status` delivered | Empty cart, parcel set down at the end | All ticked |
| Delivered as a grant | Delivered, carrier "Grant", no packed or shipped event | As delivered | Packed and Shipped show a dash and "Skipped" |
| Cancelled | `cancelled`; `dates.packed` says how far it got | Empty cart where it stopped, a barrier across the next place | Reached stages ticked, then Cancelled with its day |

- There is no refunded state. The cancelled sentence says the Ore went back.
- An unknown status falls back to placed.
- The cancel day comes only from the stored `cancelled` event. Nothing else is derived.
- A skipped stage reads "Skipped". A stage with no recorded date reads "No date" (`lib/platform/order-rail.ts`).
- **Responsive.** Four columns while the names fit. Below that, one row per stage with the same picture. The switch follows reading size, so 320px and 200% text do not split a word.

### Orders at phone width and reading size

At 560px and below, at reading sizes 150% and 200%, each order row stacks. The name takes the full width, with the quantity and price on one line beneath it. The header row is hidden visually but stays for screen readers, and the cells stay table cells, so each value is still read with its column. The `min-width: 560px` query in `orders-live.css` is the switch.

### Buyer tracking line

- When `order.tracking` is set, the order detail's metadata box adds one row: label "Tracking", the number as its value, and the carrier as a quiet hint.
- For a grant (carrier "Grant") the label is "Grant reference".
- With no tracking, nothing is rendered. No "Not provided" line while the order is placed or packed.
- The number is text, not a link. No carrier URL exists on staging, and inventing one would be a false service claim.
- Data: `OrderRow.tracking` in `lib/platform/shop-rules.ts`, written by the shipped-order transaction. No client-side value is accepted.
- This is staging only. It makes no live fulfilment claim.

## 8. Custom Orders

Participant `custom-orders/` (list, `[id]`, `actions.ts`); reviewer `reviewer/custom-orders/`; components in `_components/platform/custom-orders/` (`RequestForm.tsx`, `ResponseForm.tsx`, `custom-orders.css`).

- **Reviewer brief.** No reviewer brief covers Custom Orders separately. The reviewer rules are in the **Reviewer** bullet below.
- **Flag.** `LOADOUT_CUSTOM_ORDERS_ENABLED`. Only the value `on` opens the feature (`lib/platform/custom-orders.ts`). When it is off, the participant page says: "Custom Orders open after the first run." Existing requests stay visible.
- **Request form.** Item name, an HTTPS supplier link, key specifications, technical use, an optional project link, and country. Submitting needs at least one approved project.
- **Builder states.** Submitted, changes requested, quoted, accepted, staff declined, builder declined. A request with changes requested can be edited and resubmitted.
- **Quote.** The exact item, the staff-entered base Ore, the discount explanation, Requisition eligibility, delivery terms, and the final amount. Earlier versions are read-only. A response to an older version is rejected.
- **Accepting** shows the amount and any single eligible Requisition before confirmation. Acceptance debits the confirmed Ore once. Declining creates no debit.
- This is staging only. No supplier order is placed and no delivery is guaranteed.
- Every stage writes to the participant notification inbox. Slack alerts, if enabled, go through the existing outbox switch.
- **Reviewer.** A "Custom Orders are paused." callout appears while the flag is off, and decisions are unavailable then. An empty list reads "No Custom Orders". Every reviewer page and action checks access, and every staff decision is audited.
- **Participant empty state.** "No Custom Orders yet", with the parcel sprite (`parcel.png`).
- **Layout.** Each request is a paper sheet with its status in words. The quote's totals are Ore prices. A "Back to Custom Orders" link sits above the header. The participant form is one column at `--pf-narrow`, with no page-level horizontal scroll at 320px and 200%. Reviewer tables scroll inside their own region.
- Show no sample balances, sample prices, stock, delivery promises or eligibility thresholds.
- No motion is added.

## 9. Ledger

`ledger/page.tsx`, `ledger-data.ts`, `ledger.css`.

**Page order.**

1. Title and lead.
2. **Balance sheet** (one sheet, no sheet inside it). The Ore gem at 64px beside the spendable figure, with "You can spend" under it. A **tally** of Earned and Spent as receipt lines with dot leaders. A **claim stub** for Pending, set apart because it is not part of the sum.
3. **Entries sheet.** A heading, the one "Show" select, then the roll.

**The roll.**

- Days are grouped by UTC day, newest first. From 700px the day sits in its own column. Below that, the day heading sits above its rows.
- A perforation with the month name starts each month. It is `aria-hidden`, because each day heading already carries the month and year.
- A row reads: stamp, kind (small), reason (never clipped), time, status, and project link. Then the direction word and the signed amount. Then the balance after, which shows only when no kind filter is on.
- Direction is shown four ways: sign, word, stamp, and colour last. Confirmed entries say "Earned" or "Spent", the same split as the two totals. Pending entries say "Coming in" or "Going out".
- Pending: an hourglass stamp, a dashed outline instead of a fill, the word "Pending", and no balance.
- Row sprites: `ledger-earned.png` (pickaxe), `ledger-spent.png` (torn receipt), `ledger-pending.png` (hourglass). These are the one exception to "no sprites in table rows", at the owner's request. They have no tile or border. In dark mode they turn blue like the other sprites, so shape and words tell the three apart.

**Decided against.** A balance chart: the page holds one page of 50 entries, possibly filtered, so a series would be partial. Day or month totals: page boundaries cut groups, and a group's net includes pending. A sprite per kind: eight kinds would be noise.

**States.**

| State | Shows |
| --- | --- |
| Entries | Tally, roll, pager past 50 |
| Kind filter | Rows of that kind; no balance column |
| Kind with no rows | "No entries of this kind", with a link back to all entries |
| No entries at all | Zero tally, "No Ore yet" with the cart sprite and its two links; no filter (nothing to filter) |
| Unknown kind or bad page | The existing fallbacks |

**Responsive and access.**

- On a phone the hero, tally and stub stack. Each row's stamp sits beside its text, with the amount line under the text.
- From 360px down, the text takes the full width under the stamp. At 320px and 200% reading size, amounts and long titles wrap, with no sideways scroll.
- Stamps and perforations are `aria-hidden`. Every meaning is also in words. "Hide extra markings" removes the stamps (`pf-z-ornament`); the gem stays, because it means money. Forced colours keep the outlines, solid and dashed.
- The project link and the select are at least 44px tall. No transitions.

## 10. Owner questions and open items

- **Ore rate.** 10 Ore per approved hour is in code (`review-rules.ts`). [owner: confirm] before the price is shown as final.
- **Custom Orders level or tier requirement.** The source brief (removed, see git history) required a level or tier to submit. `custom-orders-data.ts` has no such check. Decide whether it is wanted.
- **Ledger pending wording.** The source brief (removed, see git history) worded pending rows "Not in balance yet". That phrase is not in the code. The claim stub already says: "Pending Ore is waiting for a reviewer to approve your hours. It becomes spendable when they do." Keep the code's wording unless the owner wants the brief's.
- **Expedition rewards.** The source brief (removed, see git history) labelled reward lines "Draft reward" and said the board notice says so. Neither string is in the code. Reward figures are still placeholders until the owner sets them (`lib/platform/expeditions.ts`).
- **Expedition backlog.** The "Not built" list from the removed expeditions brief (see git history) is not carried here. Open product items are in `plans/ROADMAP.md`.
- **Stardance-era shop (removed 15 Dec 2026; see git history).** Its rules that still hold are the price-box rule, the "Within reach" and "Recently added" rails, and the item-page order button. Its wishlist copy ("Wishlists open with the Shop release") and its "Popular" rail are gone from the code and are not carried.

## 11. Dropped from the source briefs (removed briefs, see git history)

- The "Why the first mock was weak" and "What feels generic or off" sections (order-ore-cart, shop-loadout-feel; removed briefs, see git history). Both are history.
- "Implementation notes (5 Dec 2026)" (shop-paper-v2, removed brief, see git history) and "Formatting pass" (expeditions, removed brief, see git history).
- The "Layout", "Hub" and "Item page" sections of `redesign-shop` (removed brief, see git history), which the removed `shop-paper-v2` and `workbench-shop` briefs replaced.
- The "Expeditions" section of `expeditions` (removed brief, see git history), which the removed `workbench-shop` brief replaced.
- The "Acceptance" sections of the source briefs (removed; see git history). Their behaviour rules are kept above in each part (for example, quote immutability and the single ledger debit in Custom Orders).

## Order confirmation window (26 December 2026)

"Review order" opens a window with the count, item, Ore total, where it goes and the note, with Cancel (focused first) and
"Place order". It replaces the inline check step for every shop item, the reviewer food grant included. A refusal shows inside
the window. Cancel, Escape and a press outside close it and keep the chosen quantity and note.
