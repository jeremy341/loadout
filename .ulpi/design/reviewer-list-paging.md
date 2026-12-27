# Paging for long lists on the reviewer desk

25 Dec 2026. Bans, ban log, reports, violations, builders, projects, tickets, news and events stopped at a fixed number of rows without saying so.

- Each list reads one page from the database (projects pages the full list it already loads) and takes its counts from count queries.
- Under each list: "Showing N to M of T" and the desk's existing Pagination. Nothing is added when the list is empty.
- Tickets: the page is in the address; changing tab or search returns to page 1. An open ticket the page does not hold (a shared link, or one just resolved) leads the list, so its result message stays. A link to a deleted ticket says so.
- Existing tokens and components only; no new controls.

## Second round, 25 Dec 2026

Proposed bans (and their tab count), ideas, reports on a builder page and the fulfilment desk also stopped at a fixed number of rows.

- Same pattern: one page from the database, totals from counts, "Showing N to M of T" under the list.
- The fulfilment desk filters, sorts and pages in SQL. Its Previous and Next pair is replaced by the shared pager; a stage, type, sort or search change returns to page 1. Searching an item matches any line of an order, not only the label.
- A builder page's Reports list is paged; its Reports figure and open count cover every report.
- MCP and search tools: the status (open by default) is applied in the database before the cut, so an old open item is not missed. Each result carries `total` and `truncated`.
