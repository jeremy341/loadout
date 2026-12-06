# Reviewer queues

The reviewer desk is a quiet worklist. Keep the existing egg palette, shell typography, segmented controls, row links, and Pixl table structure. Use the existing reviewer tokens in both themes.

## Flow and states

- Needs review keeps the software and hardware counts, project type, and live status in the table toolbar. Search matches ship name or number. Sort uses wait order. Applying filters starts at page one. Switching queue clears the type filter and search.
- Second pass defaults to final reviews. Owners can switch to ban proposals. Integrity filters and row badges are visible to viewers with the existing integrity grant.
- History combines verdicts and audit notes behind the owner gate. Preserve the reviewer and sort controls. Add a verdict filter and expandable row details for notes and checks. Bookmark redirects retain history filters.
- Reviewed and Stats keep their existing permissions. Paginate their growing tables along with the queues, integrity, history, pay progress, and age exceptions. Keep filters on page changes. Show a range and page size for single-page and empty results too.
- Review settings uses one heading and four links above the existing owner tools. Tool routes and gates stay in place.
- Reuse the existing loading and error boundaries. Empty lists name the view or active filter, with the controls still present. URLs carry view, filters and page size so refresh and Back recover the same state.

## Layout and accessibility

Use one wrapping row for controls above the queue table. Keep tables in their existing horizontal scroll containers and let the review tabs wrap at narrow widths. Use native labelled inputs, links with current state, and disclosure summaries that work by keyboard. Keep integrity-only titles readable without links. Authorize requests before reading data, and apply queue scope before filters, pagination, or count calculation.

Acceptance covers status and role boundaries, old bookmarks, filtered page ranges, and the queue, Second pass and History at 1440 and 390 pixels.
