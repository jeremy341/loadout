# Budget

Owner: the page "needs to look better". Compact and scannable, in the Program stats look. Existing calculations are unchanged; the Ore
page stays separate.

**Flow.** Programme > Budget (`/budget`), owners only. Read only.

**Layout.** One card leads with what may still have to be paid (at most), with expected, before discounts, the Ore and the internal
rate note; the reserves table sits beside it (below it under 1200px) with a small bar per line, and replaces the donut and its legend.
Then Cash (HCB balance, money in and out, remaining estimate as cash less
what may still be paid, and where cash went; "Not connected" until `LOADOUT_HCB_ORG` is set, "Unavailable" on a bad read, never a
zero or sample figure; never added to expected funding). Then Expected funding (approved hours × $8.50 once shipped to Unified, owner 26 Dec
2026; less what may still be paid and past order items, labelled an estimate, never cash received; staff only), two tiles (platform
budget, per day), then orders by month and Ore by track as bar lists from
`program-stats/charts` (details on hover, focus and tap, with a screen reader table). Line notes and other footnotes sit in "How
these are figured", closed. A compact per-reviewer earnings table (earned, paid, still owed, payout counts) sits above it.

**States.** No database: not available (production) or the sample, marked "Sample figures". No orders or no approved hours: one line.

**Accept when.** Every figure and caveat is reachable and it reads well at 1440px and on a phone, in both themes.
