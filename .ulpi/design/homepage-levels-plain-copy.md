# Homepage Levels and rewards copy in plainer words

**Status:** 13 Dec 2026, working brief on `design/homepage-loadout-fit`, requested by the owner ("levels and rewards are explained pretty bad"). Not reviewed by the owner. The [design system](../../docs/design/system/design-system.md) stays the authority.

**Surface:** `app/_components/home/LevelsAndRewards.tsx` and one rule in `app/home.css`. Nothing else on the page.

## Outcome of the Toolbelt attempts

Two Toolbelt redraws were tried after [`homepage-toolbelt-like-levels.md`](homepage-toolbelt-like-levels.md): flat 1px tiles with ink step badges, and a CSS-only miner's belt with hanging pouches. The owner rejected both ("seems AI"), so the Toolbelt stays exactly as `homepage-toolbelt-like-levels.md` left it. Neither redraw is in the branch.

## Levels and rewards copy

Plain words first, numbers unchanged (LV.20 about 275 approved hours, 20% level discount, 10% Requisition, 400 Ore minimum, 40% cap).

- Lead: "Approved hours level up your track, and your levels never reset. LV.20 takes about 275 hours in one track."
- A line under the six stops: "Each level here gives you a Requisition, a one-use savings ticket."
- Compartment heading "Savings" becomes "What you save".
- Rows: Your level, Field Requisition (a one-use ticket from the levels above: 10% off one prize that costs 400 Ore or more), Most you can save (up to 40% in total, with every discount counted), At checkout.
- Left out on purpose: General Requisition and Flagship. They are detail for the Pricing doc, which the link under the sheet still opens.

## Acceptance

1. Levels reads top to bottom without needing to know Requisition first; no number or wording on policy changes.
2. `homepage.spec.ts` still passes (four `.facts` rows in `#progression`, `#requisitions` text "Field Requisition").

## Open items from the removed Toolbelt bridge test

The rejected `homepage-sheet-toolbelt` brief (removed on 13 Dec 2026, see git history) left one open item. It withheld the slot count ("N of M slots in use" and an empty-slot box) from the public homepage. The owner has not decided whether a count belongs on the public page. Draft values stay labelled.
