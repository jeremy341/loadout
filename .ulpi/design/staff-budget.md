# Budget

Owner: the page "needs to look better". Compact and scannable, in the Program stats look. Existing calculations are unchanged; the Ore
page stays separate.

**Flow.** Programme > Budget (`/budget`), owners only. Read only.

**Layout.** One card leads with what may still have to be paid (at most), with expected, before discounts, the Ore and the internal
rate note; the reserves table sits beside it (below it under 1200px) with a bar per line. Then, two up: Expected funding (approved
hours × $8.50 once shipped to Unified, owner 26 Dec 2026, as bars against what may still be paid and past order items, then the
estimate left; never cash received; staff only) and Cash (HCB balance, money in and out, remaining estimate as cash less what may
still be paid, where cash went; "Not connected" until `LOADOUT_HCB_ORG` is set, "Unavailable" on a bad read, never a zero or sample
figure; never added to expected funding). Two tiles (platform budget, per day). Two up: order costs by week (trend, with month
totals) and Ore by track. Reviewer earnings: bars of earned with the paid part solid, then the table. Footnotes closed. Graphs are
`program-stats/charts` (details on hover, focus and tap, with a screen reader table). Type is a step or two above the desk's captions.

**States.** No database: not available (production) or the sample, marked "Sample figures". No orders or no approved hours: one line.

**Accept when.** Every figure and caveat is reachable and it reads well at 1440px and on a phone, in both themes.
