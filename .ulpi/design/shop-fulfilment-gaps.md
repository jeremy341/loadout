# Shop, order and fulfilment gaps (23 Dec 2026)

Scope brief for closing the gaps against Pixl's shop and fulfilment (owner: build all gaps; owner removals stay removed). Binds to
`DESIGN.md`, `docs/design/system/design-system.md`, `shop-ordering.md` and `fulfilment-desk.md`. No new tokens, fonts, colours,
motion, icons or art. Buyer pages use the existing `components/ui` and `pf-paper` sheets; the desk and staff shop use
`reviewer-dash/app/_ui` components.

Design read: forms and records on two existing products (participant paper UI, quiet staff desk), for builders of 13 to 18 and a
small staff. The bet is plain words and no new surfaces.

## Flows and states

- **Buyer shop.** List, item page, wishlist, order pages and the order action read one catalogue (the database, or the file while
  the database has no items). Hidden and deleted items: not listed, item page is a 404. Sold out: listed with a "Sold out" status,
  the order button is off and says why. Low stock (limited, or 5 or fewer): "N left". Personal items: only their person sees them.
- **Order.** Quantity, optional note to the fulfiller, "Review order", then a confirm step: item, quantity, total, where it goes
  (address lines from the buyer's own session, or "No address on file" with what happens next; grants and digital items say nothing
  is posted), "Place order" and "Back". Focus moves to the confirm heading; Escape is not needed (inline, not a dialog).
- **Buyer order page.** Cancelled shows the staff reason. A claimed order has no cancel button and says why. A no-parcel order shows
  "Your link or code" once delivered; only the buyer sees it.
- **Desk.** Sort (newest, oldest, longest waiting) as text links beside the existing chips; an "Idle" column in days. Order page:
  price source links under Items; buyer note, Slack and profile links in Buyer (only for whoever may see buyer details); unclaim,
  undo shipment (reason required) and cancel (reason required) as existing disclosure rows. No-parcel orders swap "Mark ordered /
  shipped" for one "Send link or code" form. Grants page: table with tick boxes, CSV download, bulk "Mark sent".
- **Custom Orders.** Accepted requests get the same claim, ordered, shipped, delivered steps on their page.
- **Fulfiller page.** Figures, open claims, shipped history, payouts, and a link to Team & roles (the one place the role is removed,
  owner decision 21 Dec 2026). No leaderboard.
- **Staff shop.** Add item, edit, delete (confirm tick), CSV upload with a preview and a replace or skip choice per clash,
  personal items. Every change has "Save silently".

Every form shows its refusal above the fields, disables its button while it runs, and keeps labels visible. Tables scroll in their
own region; at phone width the existing card lists apply. Targets stay at least 44px. Nothing new animates.

## Acceptance

Buyer price, visibility and stock match checkout. A code never appears in a log, audit row, notice, export or staff list. Refunds,
payouts and reversals are ledger rows; nothing is edited. Undoing a shipment keeps the fulfiller's payout, and sending the order
again pays again, as in Pixl (owner, 24 Dec 2026). No money moves and no HCB call. Keyboard and screen reader can do every
step. No new design-debt counts.
