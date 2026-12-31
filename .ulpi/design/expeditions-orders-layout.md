# Expeditions, Orders and Custom Orders layout

**Status:** 27 Dec 2026. Orders and Custom Orders: layout only. Expeditions: redesigned, with features cut. Paper sheets, torn edges, colours, faces, sprites, tokens and the sidebar stay as they are.

**28 Dec 2026:** boxes are plates now, and expedition cards no longer scroll sideways. [orders-money-plates.md](orders-money-plates.md) says which, and wins where the two differ.

**Design read.** A signed-in builder checking what to do next or where a parcel is. Each page has one main thing; only that is paper. Everything else sits on the page with rules between.

## Expeditions (redesign)

**Design read.** An expedition is a guided project: you put it on one of your own projects and that project's approved hours walk you through its steps. The list's one job is picking one (or going back to yours); a page's one job is the next move.

- **List.** "On your projects" comes first, only when something equipped is unfinished: ruled rows with the expedition's picture, the project, the next step and the step meter. Then one trail per track (Tools, Systems, Compute, Hardware), cards left to right in the order they open. A card is paper: picture, name (the one link), one line, state (with "After ..." when locked), length. Three across from 1100px, two from 640px, a sideways row on phones; cards keep one width in every track.
- **Page.** A large picture on paper beside the name, line and draft reward. Under them the one next move: the builder's projects in this track, each with its own Equip button (the list scrolls inside itself past five; a project that can't take it says why and has no button), or "Write a journal entry" once equipped, or the expedition to finish first, or "Start a project". Then the steps as a numbered route, each with the approved hours that count it, ending in "Send it in" with what to send and the line that submitting opens with the release.
- **Project Toolbelt tab.** On the page, between rules. The equipped expedition with Take off, or only the ones that can be equipped now.
- **Pictures.** Each expedition uses one of the owner's sprites on the track's notebook paper (`mission-art.ts`), at whole multiples of the 32px file.
- **Cut.** Search, track select, pager and count line (ten expeditions); state sorting and the lead sheet; level words (order and hours say it); the equip sheet; the side column (reward, needs first and send in now sit where they are used); locked and finished rows on the Toolbelt tab.
- **Old addresses.** `?q`, `?track`, `?page` and `?status` redirect to the list, at the track's heading when one is named; `/dashboard/expeditions` still redirects.
- **States.** Closed (one line), sample preview (PageNote), ready, in progress, equipped, locked, done, no project in the track, refusal under the button. Rewards stay marked as drafts.

## Orders and Custom Orders

- **Orders.** "On the way" holds a sheet with a rail for each open order. "Past orders" holds delivered and cancelled orders as ruled rows without a rail; the rail stays on the order's page.
- **Wishlist.** Ruled rows: picture and name, price, Remove.
- **Order page.** Facts are one ruled line. The progress rail is the one sheet; delivery and items follow under rules.
- **Custom Orders.** The request form is the sheet; requests are ruled rows. On one request the item is the page title, the current quote is the sheet, then delivery, your request and history.

## States and accessibility

Sample data is named in one line (PageNote): expeditions always, orders and the wishlist when local fixtures stand in, the order page for a fixture order. Provisional wording stays. One `h1`, headed regions, an expedition's steps are a list with the next step marked `aria-current` and "done" in words. Links keep 44px targets; rows stay one link. One column on phones and at 150% and 200% reading size. No new motion.

## Acceptance

No sideways scroll and no axe WCAG 2.2 AA violations at 1440 and 390, dark and light. Design debt does not rise.
