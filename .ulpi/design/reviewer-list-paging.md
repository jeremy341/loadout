# Paging for long lists on the reviewer desk

25 Dec 2026. Bans, ban log, reports, violations, builders, projects, tickets, news and events stopped at a fixed number of rows without saying so.

- Each list reads one page from the database (projects pages the full list it already loads) and takes its counts from count queries.
- Under each list: "Showing N to M of T" and the desk's existing Pagination. Nothing is added when the list is empty.
- Tickets: the page is in the address; changing tab or search returns to page 1. An open ticket the page does not hold (a shared link, or one just resolved) leads the list, so its result message stays. A link to a deleted ticket says so.
- Existing tokens and components only; no new controls.
