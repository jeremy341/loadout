# Staff pay in tenths of an Ore

Scope: reviewer and fulfiller pay only. Builders' pay, shop prices and every spend stay whole numbers.

## Rates (owner, 30 Dec 2026)

| Verdict or action | Ore |
|---|---|
| First-pass approval | 1.0 |
| Final approval | 2.0 |
| Changes requested, either pass | 0.5 |
| Confirmed ban | 1.0 |
| Item order shipped, per order | 1.5 |
| Grant, link or code sent | 0.5 |

Pixl pays 4 px (about 0.9 Ore) per approval, 2 px per change request, 6 px per item order and 2 px per grant.

## How a part Ore works

Pay adds up per person. Every payment gets its own ledger row that reads what was paid, for example +0.5. Only whole Ore can be spent: each time the running total passes a whole Ore, that row books it, and the rest counts towards the next one. The balance reads the whole figure, for example 360.2. Every price is whole, so 360.2 buys something for 360 and 0.2 stays. (`LedgerEntry.amountOre` is the spendable part; `partTenths` is what the row reads on top of it.)

## UI

- **Everywhere Ore is read:** balances, Ledger rows and their running balance, totals, the Ore log and its CSV, a builder's history and totals on the desk, budget, program stats, the public API (amounts and balances are numbers) and the data export show the part Ore. No separate line about it. A person without a part Ore sees no change.
- **Reviewer pay page:** the rate inputs take steps of 0.1. Waiting, due and the pay buttons show one decimal.
- **Fulfiller pages, My desk, Budget, notices:** one decimal where there is a part Ore, none otherwise.
- No new components, colours or motion. The figure keeps its size and font. At 375px the longer figure must not overflow.

## Acceptance

- A 0.5 payment is never dropped, and two of them put 1 Ore on the balance.
- 360.2 buys something for 360 and keeps 0.2; it does not buy something for 361.
- The previous release can still write review pay while the new database schema is in place.
