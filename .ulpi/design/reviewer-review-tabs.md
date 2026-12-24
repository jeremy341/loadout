# Reviewer site: the review tabs

**Status:** Scoped implementation brief, 24 Dec 2026.
**Owner decision:** the review tabs match the reference dashboard's, in its order and with its labels (owner, 24 Dec 2026).
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [reviewer-queues-v2.md](reviewer-queues-v2.md).
**Surfaces:** the tab strip on `/review`, and `/review/proposed-bans`, `/review/spot-check`, `/review/log`, `/review/audit`.

## Rules

| Tab | Who | Page |
| --- | --- | --- |
| Needs review, Reviewed, Stats, Ending score | reviewer | unchanged |
| Fraud reviews | fraud grant | unchanged, renamed |
| Proposed bans (count) | owner | ship table with search, sort and pager |
| Spot check (count) | owner, final reviewer | ship table with search, sort and pager |
| Reviewer log | owner | verdict, reviewer, project, repo and demo checks, time, hours, date |
| Audit notes | owner | reviewer, sort and order pickers; one reviewer adds totals and a table; note cards |
| Guidelines | reviewer | unchanged |

Old addresses redirect. Existing cards, tables, badges, pickers and pager only; no new tokens, fonts, assets or motion.

The tab strip wraps onto a second row at every width, so no tab is cut off.
