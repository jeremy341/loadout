# Shop and money screens: LOADOUT feel pass

**Status:** implemented 11 Dec 2026 on a working branch. Not reviewed by the owner yet.
**Surface:** participant platform, `app/(platform)/dashboard/(shell)/`: `shop/(list)`, `shop/[id]`, `shop/expeditions`, `shop/expeditions/[id]`, `custom-orders`, `custom-orders/[id]`, `ledger`, `referrals`. Orders pages and the project page are out of scope.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md) and [Field Zine](../../docs/design/system/ui-theme.md). No new tokens, no new sprites, no new dependency, no schema change, no copy that states a new fact.

## Design read

Reading this as: the spending side of a mining programme for teen builders. Ore comes out of the ground as approved hours and goes over the counter as parts. The screens should look like the same field zine as the rest of the platform: cut paper sheets, pixel headlines, the Ore gem on every price, track colours as ink only. Dials: variance 3, motion 2, density 5 (work screens, no ambient motion).

## What feels generic or off (from the before screenshots)

Screens checked at 1440, 390 and 320 wide in both themes, with the local seed (170 Ore, four ledger rows) and one quoted Custom Order in a private database. Before set: `R/ui-shots/shop/before`.

1. **Track colour as a fill.** Shop card tags and the item page's Tags row draw a filled square in the track colour before the track name; Expeditions draw the same square before the track on every card and on the expedition header. The owner's rule is track colours as ink only.
2. **The step meter is yellow on paper.** On the expedition page the Steps box sits outside the `data-track` header, so the meter falls back to the accent: in the light theme that is yellow cells on cream paper (the design system bans yellow as a state marker on paper; it measures about 1.1:1). On cards the cells are track-colour fills, again colour as a fill.
3. **A boxed button on every shop card.** Each card ends in an outlined, shadowed "Save to wishlist" button: 24 to 86 extra boxes on the hub, which crowd the grid and fight the one filled action per screen. The owner prefers clickable text over boxes.
4. **Custom Orders look like a different product.** Prices are plain text ("323 Ore") instead of the shared Ore price (gem, figure); the details and the quote are divider-ruled definition lists, where the rest of the money screens use alternating paper rows; the detail page puts a boxed "All requests" button in the title row instead of the back link every other detail page uses; the working discount line uses a dash character as a separator; the request list status and quote are loose text lines; gaps between sheets are 48px against 24px elsewhere.
5. **Empty states without the house art.** The shop's "no items" states and "No Custom Orders yet" are bare sentences, while the Ledger's empty state carries a sprite.

Ledger and Referrals already read as LOADOUT (receipt roll, ledger sprites, numbered steps) and are left as they are.

## Changes

| Where | Change | Reuses |
|---|---|---|
| Shop card and item Tags | No filled square; the track name is written in its track ink (`--tk-ink`). General stays plain ink. | `data-track`, `--tk-ink` tokens |
| Expedition card and header | The track word in its track ink, no square; the track sprite stays beside it. | `TrackIcon`, `--tk-ink` |
| Step meter (Expeditions list and page only) | Done cells are solid ink (`--pf-fg`), open cells outlined in muted ink. The Toolbelt panel on the project page is not touched. | tokens only |
| Shop card wishlist | A quiet text control (star and words, no box, no shadow) under the card, still a real 44px button with the same name and states. The item page keeps its boxed secondary under the primary. | `Button` variant `text` |
| Custom Orders list | Each request is a paper sheet with its status in words and the current quote as the shared Ore price. | `OrePrice`, `pf-paper` |
| Custom Order page | "Back to Custom Orders" link above the header (as on Shop and Expedition pages); request details and the quote as alternating paper rows, the totals as Ore prices; no dash separator; 24px between sheets. | `pf-back`, `OrePrice`, the item page's row style |
| Empty states | Shop "no items" and "nothing you can afford" show the empty ore cart; "No Custom Orders yet" shows the parcel. | `ore-cart.png`, `parcel.png` via `EmptyState icon` |

Unchanged on purpose: every Provisional, Sample preview and Staging callout (they label draft values), prices, discounts, flags, the one primary button per screen, Ledger and Referrals layouts, copy apart from the dash.

## States

- Shop hub: catalogue, filtered, empty search, nothing affordable, 404 item. Item page: photo, sprite, locked.
- Expeditions: list, empty search, detail (done, in progress, locked).
- Custom Orders: feature off (closed notice), on with form, list empty, list with a quoted request; detail submitted, changes requested, quoted (accept and decline), accepted, declined.
- Ledger: entries, empty filter. Referrals: not open.

## Accessibility and responsive rules

- Track names stay in words; colour is never the only signal. `--tk-ink` tokens already pass text contrast on paper in both themes, and forced colours fall back to system text.
- The wishlist text control keeps `--pf-control` height (44px, 52px with Larger controls), its accessible name ("Save to wishlist: name") and its live status.
- The meter stays `aria-hidden`; the count is written beside it.
- 320px: no sideways scroll; Ore prices wrap under their label.
- Reduced motion, Pause motion, forced colours and stronger contrast: nothing new moves; ink cells use `CanvasText` under forced colours through the existing token overrides.

## Acceptance

- After screenshots at the same sizes and themes in `R/ui-shots/shop/after`.
- `bun run typecheck`, ESLint on changed files, `bun run design-debt` (counts may only fall), the shop, expeditions and ledger browser specs, axe passing.
