# Commit paging and search on the reviewer desk

Owner request, 25 Dec 2026: large repositories give what looks like endless pages of commits, and a reviewer needs to find specific commits.
Applies to the commit list on the ship page and the project page. Existing desk tokens and controls only.

## Paging
- 10 rows a page. Paging stops at the newest 300 commits (at most three reads of 100 from GitHub).
- First, Previous, Next, Last and "Page n of m". m comes from GitHub's total when it answers; otherwise it reads "n or more" and a "Load 100 more" button stays.
- A page not yet loaded is read when it is asked for. A failed read keeps the current page and says so.
- History older than the cap is a link to the repository's commits on GitHub.

## Search
- A visible label "Search commits" over a search input. Escape clears it.
- Matches the first line of the message, author, co-authors, and a short (4 or more characters) or full SHA. All words must match.
- The line under the input says what is covered, for example "the newest 100 of 4,210 commits". While searching, a button reads the rest up to the cap.
- Beyond the cap: a link to GitHub's commit search, or to the commit itself for a SHA of 7 or more characters. No new GitHub calls from the desk, so the token stays server side.

## States and access
- The match count is announced once per change in a status region. No matches: empty state with Clear search.
- Buttons stay focusable at the ends (aria-disabled). Desk single-key shortcuts already skip text fields.
- Narrow columns: controls wrap; the stacked rows are unchanged.

## Coded time
- The Coded column always shows. "0m" means a window that was read and held no time. Otherwise the cell gives a short reason: sample ship, no tracked time, teammate not linked, Hackatime not connected, couldn't read, first commit, previous commit not loaded, too old to read, or not read here.

## Above the list

One row: repo, count and dates, then a small search box (label for screen readers). What the search covers and the match count show only while searching. The "Coded" explanation is the column head's tooltip.

Line counts and diff lines use the status green and red, with the + and - kept.
