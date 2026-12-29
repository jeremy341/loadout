# Orders, Custom Orders, Ledger, a shop item and Expeditions on plates

**Status:** building, 28 Dec 2026. Binds to [platform-plates.md](platform-plates.md). Look and layout only: data, rules, server actions and
addresses stay as [shop-and-money.md](shop-and-money.md) and [expeditions-orders-layout.md](expeditions-orders-layout.md) have them. Where those
two say "sheet", this file says which boxes are plates now.

## Shared parts
- Every page opens with `PageHeader`. A page for one record has a `BackLink` over it.
- `CountLine`: the Projects line (name, hatched rule, count) over a list.
- `records.css`: a list is one plate with ruled rows; a record is a wide column beside a 280 to 340px one from 1024px, one column below and
  at 150% and 200% reading size; an empty page is one centred dashed slot as wide as the page.

## Screens
| Screen | Torn sheet | Layout |
| --- | --- | --- |
| Orders | none | An openable plate for each order on its way, with its rail across the foot. Past orders and saved items are rows in one plate |
| One order | Progress | Progress, then link or code, then items; placed, items, total and tracking beside them |
| Custom Orders | none | The requests across the page, newest first. A button above them opens the form (short fields in pairs, 56em at most); with no request yet the form is open (29 Dec 2026, owner) |
| One request | The current quote | Quote, or the form when changes are asked for, then the request; delivery and history beside them |
| Ledger | The balance | One strip: what can be spent, earned, spent, pending. Then the entries, one plate for each month with ruled day groups |
| Shop item | The price | Name in the page header. Photo and About left, price right |
| Expeditions | none | Openable plates, one row for each track, as wide as the page. No sideways scroll; compact rows on a phone |
| One expedition | The next move | Steps left, picture, reward and next move right. The next move comes first on a phone |

Notifications have no page and no bell (29 Dec 2026, owner): Hannes sends them on Slack. The switches are the Notifications tab under
Settings; reviewer switches show only to reviewers, and the staff pay switch only to reviewers and fulfillers. A builder with no linked
Slack account is told there that nothing can reach them. `/dashboard/notifications` redirects to the tab.

## States and accessibility
Every state, note and refusal stays. The disabled "Add an item" button on a closed wishlist goes: the sentence beside it says the same.
Links and buttons keep 44px, one link for each row, colour never alone, no new motion.
