# Ledger: tally and receipt roll

Status: scoped presentation pass, 3 December 2026. Binds to [ui-theme.md](../../docs/design/system/ui-theme.md). Supersedes the Ledger paragraph of an earlier Explore brief, removed on 13 Dec 2026 (see git history). No change to data, rules, filter, URL parameters or pagination.

## Design read

Field Zine for a builder checking their Ore: a miner's account book on cut paper. Product UI, so restraint: no motion, no new colour, no new face. The memorable part is a receipt tally at the top and a roll of dated entries torn off month by month. DFII 14 (impact 4 + fit 4 + feasibility 4 + performance 4 - consistency risk 2).

## Page order

1. Title and lead (unchanged).
2. **Balance** sheet (one sheet, no sheet inside it).
   - Hero: the Ore gem at 64px beside the spendable figure (`pf-z-figure`), "You can spend" under it.
   - Tally: Earned and Spent as receipt lines with dot leaders and a printed `+` / `−` outside the figure.
   - Claim stub: Pending, dashed edge and hourglass, with the full pending sentence. It sits apart because it is not part of the sum.
3. **Entries** sheet: heading, the one "Show" select, then the roll.

## The roll

- Days stay grouped by UTC day (`h3`, newest first). From 700px the day sits in its own column; below, above its rows.
- A perforation with the month name starts each month. Visual only (`aria-hidden`): each day heading already carries month and year.
- A row reads: stamp, kind (small), reason (the main text, never clipped), time, status, project link; then the direction word and signed amount; then the balance after.
- Direction is shown four ways: sign, word, stamp drawing, and colour last. Confirmed: "Earned" or "Spent" (the same definition as the two totals). Pending: "Coming in" or "Going out".
- Pending: hourglass stamp, dashed outline instead of a fill, the word "Pending", and "Not in balance yet" where a balance would be.
- Time shows hours and minutes only (the day heading has the date); `datetime` and the full UTC tooltip stay.

## Decided against

- **Chart:** the page only holds one page of entries (50), possibly filtered, so a balance series would be partial or wrong. The per-row balance is the honest series.
- **Day or month totals:** page boundaries cut groups, and the existing group net includes pending.
- **A sprite per kind:** eight kinds would be noise. Rows use three sprites by direction, an exception to the theme's "no sprites in table rows" at the owner's request.

## Row sprites

Pickaxe for earned, torn receipt for spent, hourglass for pending: `public/loadout/sprites/ledger-{earned,spent,pending}.png`, 16 by 16 art at twice the size in the gold and ink of the other icons (source: `assets/editable/icons/build-ledger-sprites.py`). No tile or border around them. Like other sprites they turn blue in dark mode, so shape and words tell the three apart, not colour.

## States

| State | Shows |
| --- | --- |
| Entries | Tally, roll, pager past 50 |
| Kind filter | Rows of that kind, note that balances need all entries, no balance column |
| Kind with no rows | "No entries of this kind", link back to all entries |
| No entries at all | Zero tally, "No Ore yet" with the cart sprite and its two links; the filter is left out (nothing to filter) |
| Unknown kind or bad page | Existing fallbacks |

Loading, error and signed-out behaviour are the route's existing ones.

## Responsive and access

- Phone: hero, tally, stub stack; each row stacks beside its stamp with the amount line under the text.
- From 360px down the text takes the full width under the stamp. At 320px and 200% reading size, amounts and long titles wrap with no sideways scroll.
- Stamps and perforations are `aria-hidden`; every meaning is also in words. Hide extra markings removes the stamps (`pf-z-ornament`); the gem stays because it means money. Forced colours keeps outlines (solid, dashed).
- Project link and select stay at least 44px tall. No transitions.

## Acceptance

Existing accessible names, test ids and row classes stay. Spec changes: the definition list reads Earned, Spent, Pending; a row's time is `HH:MM`; each row also checks its direction word, its sign and, when pending, "Not in balance yet".
