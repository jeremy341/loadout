# Program stats

Owner asked for program figures as a desk tab: signups, retention, ship trends, review turnaround and a reviewer leaderboard.
Simple and compact, no card walls. Layout ideas from Pixl's internal dashboard stats page; no code or art copied.

**Flow.** Programme > Program stats (`/program-stats`), owners only. A Today / 7 / 30 / 90 day switch (links, `?days=`; default 30) and a Custom
control beside it: a `details` box with From and To date inputs, sent by GET (`?from=&to=`), keeping the tab. A custom range shows
its dates on the control. Reversed dates are swapped, To stops at today, the length stops at 366 days, anything else falls back to
the presets.

**Layout.** Range picker in the page head, tabs below: Overview, Tracks, Reviews, Hours, Builders, Shop (one file each in
`tabs/`). Overview: four stat tiles; signups (area) and ships (stacked areas by track); ships-by-track donut, signups-who-shipped
bars, reviewer bars. Tracks: paired columns per track with a measure switch, ships-over-time lines, share donut, approval rate
and approved hours bars.

**Graphs.** `charts/`, hand-drawn SVG and HTML. Every mark gives the same tooltip on hover, focus and tap (value, share, change
from the window before, breakdown), one tab stop per chart with arrow keys. Legends highlight on hover or focus and pin on press.
Each chart has a screen reader table. Track colours are set in `program-stats.css` and pass the dataviz checks in light and dark.
Transitions are short opacity and height changes, off under reduced motion. A track with under three builders is never named.

**States.** No database: not available. Never sample figures.
- A tab with nothing in the range: one empty state (the range, one short line, links to the longer presets, 30 and 90 days, keeping
  the tab; both for a custom range, none at 90 days). Figures as they stand now that have values stay below it, under "As it stands
  now". Too few builders to show says so instead.
- Some sections empty: their cards are left out, the rest stretch to fill the row (no holes, no tall empty boxes), and one caption at
  the foot names what is missing, small-group ones apart. A figure with no value has no tile. A bar for a small group reads "<3".

**Privacy.** Counts and reviewer display names only.

**Ranges.** Comparisons are with the same number of days just before. Figures that are as they stand now (waiting queue, stuck
orders, low stock, funnel steps, levels, Requisitions earned and unused) say so and do not move with the range. A range of one period
draws bars. Charts past 30 days group by week.

**Definitions.** UTC calendar days. A project counts once, at its latest ship. Shipped means a ship on record. Weeks are seven-day
groups ending today, at least four.

**Accept when.** Owners alone can open it, the switch works without scripts, and it reads well at 1440px and on a phone.
