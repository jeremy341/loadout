# Sidebar core box

9 December 2026. Owner: "the core box in the sidebar is good but needs to be better designed". Binds to [the design system](../../docs/design/system/design-system.md) and [Field Zine](../../docs/design/system/ui-theme.md). No new tokens, fonts, dependencies or migrations.

## Design read

One glance, on every page: how deep you are, what you dug through, and what is still waiting. It is a readout that belongs to the paper sidebar, not a dashboard widget. Industrial, quiet, still.

## What was weak in the mock

- **Hierarchy.** The row labels (0, 40, 80) are read first and mean the least. The rust heading and the figure sit at opposite ends on different baselines.
- **Scale.** Rows of 40 M are arbitrary. At 80 M the third row is one sliver; at 600 M it would need 15 rows.
- **Honesty.** Layers were drawn in an invented order. No approval date is stored, so the core cannot show time.
- **Legend.** Four items in two columns of 12px coloured text, one of them a state rather than a track.
- **Pixels.** Checks and stripes on a 4px pitch turn to noise under the film grain, and the thin layers cannot hold a pattern at all.
- **Fit.** About 140px tall in a sidebar that has 88px spare at 640px tall. It crowds the boxed theme button into a second box.

## Data

- **Depth:** the signed-in builder's own projects, the sum of `approvedMinutes`. 1 M = 1 approved hour, whole metres, never rounded up.
- **By track:** the same rows grouped by track, in the fixed order Tools, Systems, Compute, Hardware. The track figures are shared out so they always add up to the depth. Tracks with no approved time are left out. The order is not time order and the box never says it is.
- **Waiting for review:** hours of journal entries not yet approved, on the builder's own projects that are in the review pipeline (submitted, in review, fraud review, second pass). Drafts and sent-back projects are waiting on the builder, not on a reviewer.
- This is not the profile's "Ore pending review". That Ore exists only after a first pass, so it would show nothing for a project still in the queue.

## Rules

- Solid is approved, hatched is waiting. The hatch is the one already used by `.pf-depth-pending`.
- Track colour is a small fill on the sheet only. Names are written in the text colour; order and the 2px gaps carry the mapping without colour.
- No motion.
- The box takes only the space left between the links and the theme switch. From 900px it never makes the sidebar scroll. It steps down as that space shrinks and goes away when there is none.
- Below 900px (the drawer scrolls anyway) it always keeps at least its one-line form.
- It is one link to the profile, at least 44px tall, with a full sentence as its accessible name.
- It is not shown on the Docs, whose sidebar is the guide list and needs the height.

## Variants tried

- **A, core tray:** three fixed troughs whose scale grows with the total, read like text.
- **B, standing core:** an upright core with a label beside each layer.
- **C, one core:** the figure first, one core stick, named hours under it.

**C was chosen** after all three were built live in both themes.

- A: the scale numbers and the empty troughs read as a target, the scale jumps as the total grows, and the wrapped legend stays busy.
- B: the labels cannot line up with their layers, so the thin gold layer sat beside "Waiting"; it also needs height the sidebar does not have.
- C reads in one glance, keeps the same height at any total and loses its rows in a clear order. The build puts it on a sunk paper tray with the names and hours in one column.

## Steps as room runs out

Track names go first, then the "In review" line, then the core, then the box. At 100% reading size the figure shows from a window about 612px tall, the core from 628px, "In review" from 640px and the track names from 720px. The accessible name always says everything.

## States

| State | Shows |
| --- | --- |
| New builder | `0 M`, an empty core, "No approved hours" |
| Waiting only | `0 M`, a hatched core, the waiting line |
| Normal | Figure, core by track, named hours, waiting line when above zero |
| Very large | Same height; figures grow in width only |
| Banned or no profile | Zeros, as the other progress surfaces do |
