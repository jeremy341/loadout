# Shop: find line and wishlist, paper platform v2

Scoped spec, written before code, 5 Dec 2026. Binds to `.ulpi/design/DESIGN.md`, `.ulpi/design/paper-platform-v2.md` and `docs/design/system/design-system.md`. Prices, locks, eligibility and ordering rules do not change.

## Design read

A parts counter for teenage builders, on a laptop or a phone: find a thing, see what it costs, keep it for later. The cut-paper look stays. The change is a shorter top, one find line, and a wishlist control that says what it does in words. Dials: variance 2, motion 1, density 4. No new colour, font, asset, breakpoint or animation.

## Hub, top to bottom

1. Heading "Shop" and one line: "Parts, grants and gear, priced in Ore."
2. Find line (`FindLine`): "Find" label, boxed input, quiet Search button, Sort (`PaperSelect`: Featured, Price low, Price high), "Affordable only", and the star link "Saved N" to the wishlist. One row at 1440.
3. Level discount: one quiet line, "Your level discount" and four track links. Names are muted, figures take the track ink. Two rows of two on a phone, so each link stays 44px tall with no sideways scroll.
4. Tag tabs, unchanged.
5. Recently added rail, Within reach rail (as before), then "All items" with its count on the heading line.

The loading skeleton and the item page keep their shapes.

## Wishlist control

One real `<button>` (kit `Button`) with a 12 by 12 pixel star and words. It is on every card, under the card link (never inside it), and in the price sheet of the item page under the order button. It shows whether ordering is on or off.

| State | Words | Star | Press |
|---|---|---|---|
| Not saved | Save to wishlist | outline | saves at once |
| Saved | Remove from wishlist | filled | starts the undo time |
| Just removed (6 seconds) | "Removed." and a button, Undo | outline | keeps it saved, nothing is sent |
| Sending | the target words | target | ignored, `aria-disabled`, focus stays |
| Failed | the old words, and one error sentence under the button | old | try again |

- The words carry the state, so there is no `aria-pressed`.
- Accessible names add the item: "Save to wishlist: Raspberry Pi 5", "Undo removing Raspberry Pi 5". The visible words come first.
- It is the same button element through save, remove and undo, so keyboard focus never drops.
- The removal is sent when the undo time ends, or at once when the page is left inside the app. Closing or reloading the tab inside the time keeps the item saved.
- Two cards for one item (a rail and the list) always show the same state.
- One polite live region per page speaks the result. It has no `status` role, so the item count stays the page's one status.
- A save reserves no stock and locks no price, so it does not wait for the ordering switch.

## Responsive

- 1440 and 1280: find line in one row, four cards across.
- 700 to 1279: the find line wraps as it needs to.
- Under 640: search box and button on the first row; Sort and "Saved N" on the next; "Affordable only" after them. Two cards across.
- 320: nothing scrolls sideways. "Remove from wishlist" wraps to two lines inside the 44px button.
- Reading size 150% and 200% on a phone: everything stacks in one column.

## Motion

Only the kit's press and hover on buttons (transform, under 200ms, off with reduced or paused motion). The undo time has no countdown animation. Card hover stays: underline on the name and the arrow, now tied to the card link only.

## Accessibility

44px targets, the global focus ring, no colour-only state (words and star shape), polite announcements, errors as `role="alert"`, forced colours through the kit components.

## Acceptance

1. The shop search is `FindLine`; no filled blue Search button; Sort is `PaperSelect`; the plain GET form still keeps tag, sort and affordable.
2. A star control with words is on every card and on the item page with ordering off, and it saves.
3. Remove shows Undo; Undo sends nothing; leaving the time to run removes the item.
4. The count reads "Saved N" with a space.
5. At 390 the first card starts inside the first phone screen, and no width from 320 to 1440 scrolls sideways.
6. Design-debt counts do not rise.

## Implementation notes (5 Dec 2026)

- Wishlist control: `app/_components/platform/ShopWishlist.tsx` (new). It uses the kit `Button` and the star paths exported by `SaveButton.tsx`. `SaveButton` itself is unchanged: it is the project bookmark, a different action.
- Save action: `toggleSaveAction` in `shop/[id]/actions.ts` takes `intent` ("save" or "remove"). It no longer waits for the ordering switch. It revalidates `/dashboard/shop` so the Saved count updates.
- Shared state: every card and the item page for one item read one module-level store, so the rail and the list never disagree. The removal timer lives in the same store. Leaving the last card for an item sends a waiting removal at once.
- Saved state comes from `listSaved` (real saves) on the list and the item page. The Orders wishlist still uses `savedForViewer`, which shows fixtures in development when there are no real saves.
- Find line: `FindLine` with a `PaperSelect` for Sort, the "Affordable only" link and the `Saved N` link as children. The label is "Find" and the sort label is "Sort".
- `SaveToggle` (expeditions) is no longer used by the item page. It is left in place for its owner to delete.
