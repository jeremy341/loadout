# Staff Ore log, builder history and fulfiller leaderboard

Owner asked for Pixl's "Pixels" log as an Ore page, Ore history and shop orders on a builder's page, and a ranked fulfiller
leaderboard. Layout ideas from Pixl's internal dashboard; no code or art copied. Simple, compact, little text, no card walls.

**Flow.** Programme > Ore (`/ore`), owners only: four program totals, a row of small filters, one table newest first, 50 a page.
Builder names link to their page. A builder page gains two folded sections, "Ore history" and "Shop orders". Fulfillers gains a
"Leaderboard" table under the roster.

**States.** No database: not available. No rows, or none matching: one short empty state. Never sample figures.

**Responsive and access.** Tables stack into labelled rows under 900px (`stacked-table.css`). Filters are labelled form controls and
work without scripts; folded sections are native `details`. No motion, no new icons or art.

**Privacy.** Display name and handle only. No address, note or delivery code. An order number links only for someone who may open
the order.

**Definitions.** Totals are program-wide and ignore the filters: Given is confirmed earnings net of corrections, Spent is purchases
and funding net of refunds, Outstanding is Given less Spent, Pending is apart. Dates are UTC days. Completed orders count as the
roster's Shipped does; Ore paid matches the fulfiller's own page.

**Accept when.** Owners alone can open the log, filters and pages hold in the address, and fulfiller numbers agree across pages.
