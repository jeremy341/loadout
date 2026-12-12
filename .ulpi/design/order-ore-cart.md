# Order rail and ore cart

Status: written 9 Dec 2026 on the owner's request ("ore cart i also like it but it needs to be better designed"). Not reviewed by the owner yet. Staging only; no live fulfilment claim. Binds to [`DESIGN.md`](DESIGN.md), the design system and Field Zine.

**Design read:** a build-in-public mine, shown with restraint. The order steps become a mine rail and a cart carrying the parcel stands where the order is.

## Why the first mock was weak

- The cart was a 32px front-view sprite, the same size as the tick tiles, so it read as one more icon in a row of squares. The three filled tiles were louder than the cart.
- The connector was drawn between the nodes as a line over 4px dashes, so it read as a dotted border, broke at every step and gave the cart nothing to stand on.
- The cart replaced a number badge instead of standing on the rail.
- Delivered and shipped were the same picture with the cart one place to the right.
- It reused `sprites/equipment-box.png`, which is the picture of the $10 parts grant.
- On the phone the rail ran downwards as short ladders, with a cart riding a vertical track.

## Direction

Three prototypes were built on the real page. **A (chosen):** one continuous track with the cart on top. **B:** an incline climbing to the surface; the slope read as a wobbly dashed line and cost height. **C:** a ruler-like gauge with a stage tag; it said the stage a third time and stopped reading as a rail.

## Anatomy

1. A picture row (`aria-hidden`): the track, the end of line, the cart and, by state, the set-down parcel or the barrier.
2. A text row: an ordered list of the stages, aligned under four equal columns. It carries the whole meaning without the picture.

The cart marks "now", so stages have no boxes or numbers. A stage that happened has a small pixel tick, a skipped one a dash, a cancelled one a cross, the current one bold rust (dark: peach) text, a future one muted text.

Art: pixel sprites in `public/loadout/sprites/`, made by `assets/editable/icons/build-rail-sprites.py` and shown with `PixelSprite`. They use the five house colours only, are the same in both themes, and are 16×16 art like the owner's track icons. One art pixel is 2 screen pixels in the list (a 32px cart) and 4 on the order page, at every reading size; the whole drawing, track included, shares that size. The track is seen from the side, like the cart: one rail all the way, gold as far as the order has come and dark steel ahead (the dim yellow piece in dark mode, since 10 Dec 2026: steel on a dark sheet read as a cut-off rail). (Bare sleepers ahead were tried; the owner read them as a cut-off rail.)

Changed 9 Dec 2026: the first art was a brown 24×18 SVG coloured by theme tokens. It did not match the other sprites and the sprite check could not see it.

## States (all that the code can produce)

| State | Data | Picture | Text |
| --- | --- | --- | --- |
| Placed, packed, shipped | `status` | Loaded cart on that stage; gold rail behind it, steel rail ahead | Earlier ticked, this one current, later muted |
| Delivered | `status` delivered | Empty cart, parcel set down at the end of line, rail all the way | All ticked |
| Delivered as a grant | delivered, carrier "Grant", no packed or shipped event | Same as delivered | Packed and Shipped: dash, "Skipped" |
| Cancelled while placed or packed | `cancelled`; `dates.packed` says how far it got | Empty cart where it stopped, a barrier across the next place, no track beyond | Reached stages ticked, then Cancelled with its day. Unreached stages are not listed |

Not shown: a claimed or flagged order (staff only). There is no refunded state apart from cancelled; the page says the Ore went back. An unknown status already falls back to placed.

The cancel day is read from the stored `cancelled` event. Nothing else is derived or invented.

## Flow and placement

- Orders list: compact (names only) inside the order sheet, now also for cancelled orders.
- Order page: the Progress sheet, with the day under each name ("Not yet", "Skipped" or "No date" where there is none), then the next-step sentence. A cancelled order shows the same sheet with the cancelled sentence, in place of the separate callout.

## Responsive and accessibility

- The list is four columns while the names fit. Below that (container query in `em`, so it follows reading size) it becomes one row per stage under the same picture. This covers 320px and 200% text without splitting a word.
- Each stage says its state in words for screen readers; the current and cancelled stages carry `aria-current="step"`. Colour is never the only signal: mark shape and weight differ too.
- The ink outline and yellow fill read on light and dark paper and in forced colours, and the gold and steel parts of the rail differ strongly in lightness, so they hold in greyscale.
- The marks beside the words are 12px, and 24px at 200% text; the drawings do not change.
- No motion. Nothing is clickable, so there are no new targets.

## Acceptance

- Whole-pixel art, crisp when zoomed, in both themes.
- Delivered is told from shipped at a glance, and in greyscale.
- No sideways scroll at 320 and 375, or at 200% reading size.
- Referrals' numbered steps and the expedition tick are unchanged.
- Unit tests cover every row of the state table; one browser check covers the cart.
