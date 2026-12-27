# Explore, Ideas and the public Review Queue

**Status:** record of the discovery screens as they are built on this base, written from the code on 15 Dec 2026. It replaces the Explore, Ideas, Review Queue and discover briefs of Nov and Dec 2026 (removed; see git history). Where a dated brief and the code disagree, the code wins. Items the owner has not settled are marked **[owner: confirm]**. The shell is in [platform-shell.md](platform-shell.md); the Community pages are in [community.md](community.md).

**Surface:** `/dashboard/explore` (the builders feed) and `/dashboard/explore/[id]` (a public project), `/dashboard/ideas` and `/dashboard/ideas/[id]` (the live idea board), and `/review-queue` (public, in the visitor frame and the signed-in frame). Components are in `apps/landing/app/_components/platform/` (`ExploreFeed.tsx`, `ExploreSearch.tsx`, `ExploreCard.tsx`, `IdeaBoard.tsx`, `IdeaControls.tsx`, `IdeaSheets.tsx`, `IdeaPageView.tsx`, `IdeaSearch.tsx`) and `apps/landing/app/review-queue/` (`ReviewQueue.tsx`, `queue.css`).

**Guards:** `e2e/explore.spec.ts`, `e2e/community.spec.ts` (Ideas on Community), the review queue checks listed under Verification below, and `bun run design-debt`.

## Design read

Discovery for teenage builders on a laptop or a phone, inside the paper workbench. These are lists to read and choose from, so they get one page header, text tabs, dividers instead of frames, and one navigating-card idiom. The brand lives in the shell, not on these pages.

## Discover rules (apply to every page here)

- One `PageHeader` per page: a title and one lead line.
- Section tabs are text links with `aria-current="page"` (the `Tabs` component).
- No frame around a list, a table or a goal. Dividers do the separating.
- One card idiom: a card is one link target. Controls that act on the card (kudos, save) sit above the link and are separate controls.
- Motion is feedback only: at most 120ms, off under reduced motion. Cards have no hover lift; the response is the cursor, the border and the title colour.
- No hatching, no ruler, no hard-shadow lift in this area.
- Styles are token-only.

## Explore (builders feed)

- **Header and tabs.** The title "Explore". Section tabs: Builders (the feed) and Ideas (the board). Tabs come from `EXPLORE_TABS` in `lib/platform/nav.ts`.
- **Controls.** One search field (matching a project title, its description or its builder's name), a track row with the four tracks, and a Saved control. A "Saved" row is its own show-row so the track row holds only tracks.
- **Grid.** A card is cover, title, two lines of description, the author, the entry count and the time. Kudos and Save are separate controls above the card link.
- **Load more.** The feed is paged. "Load more" is a button while it loads (busy). It is also a plain link, so the feed works without script. The count line is a live status.
- **States.** Empty (no projects), no match, nothing saved, saved with no match. Loading more (the button is busy). Error: an inline error with "Try again". Script off: Load more is a link.
- **Covers on phones.** Below 560px the cover is shorter, so a long feed does not become a wall. The sticker and the letter still show.

## Public project (`explore/[id]`)

- The public project page is read-only for visitors. Its opening notice and shared styling belong here; the project head and journal belong to [projects.md](projects.md).
- **One filled button.** The only filled button on the page is "Post comment". Save and kudos never become a second filled plate. On state (saved, given kudos) keeps the paper box: a solid star or heart, the word, and a 3px rust inset lower edge.

## Ideas (the builder idea board)

Live, not the static Community page. It is the one place builders vote on ideas, and it is not redirected.

- **Board, top to bottom.** Title and one lead line; the Explore tabs; the board controls below the tabs, clear of the account chips: New and Top, the search field, and Open, Taken and Closed beside "Share idea" on populated boards. The two groups wrap on phones.
- **"Share idea"** is the one filled button. It opens the platform modal (`PfModal`) with the title field focused. Escape and Cancel close it and return focus; the draft stays in the form. Sharing closes the modal and leaves "Open it" under the button. The character caps keep their messages and reserve the same space as the builder types.
- **Sort and filter.** New is the default order. Top is available. `?sort=controversial` still works from an old link. `?status=` and `?q=` are unchanged.
- **Populated boards.** Plain sheets, two columns where each can be 440px wide. Each idea shows the author, the date, a status tag, the title, and an excerpt of 180 characters with "Read all". The foot row has an up arrow, the score, a down arrow, and "Apply" on another builder's open idea.
- **Empty states.** An empty Open board is one centred cut-paper sheet with a small static pixel document (decorative), "No open ideas yet", and "Share idea". The track sprite row and the starter panel are not on the board. An unsearched empty status keeps the Open, Taken and Closed links and hides sort and search. A search with no matches keeps all the controls, shows "No ideas match" and "Clear search and filters". Empty Taken and Closed explain the status and give the same clear action.
- **Idea page** (`/dashboard/ideas/[id]`). One reading column: back link, title, author line, and one sheet with the full text and the vote controls with "N up · M down". Then the Applications (author, with Accept, Decline, Close or Reopen), or Apply, or one line saying the idea takes no applications.
- **Votes.** A pressed vote is a solid arrow on a filled plate, against a hollow outline. Targets are 44px. A refusal message wraps under the controls and never changes their width. Pending votes are `aria-disabled`. Your own idea shows the score and "Your idea".
- **Not ported from Pixl** (needs an owner decision, because each would change data or rules): collaborator roles, an hour estimate, an image and the "wanted" poster, deleting an idea, one vote that cannot be changed, applying without a message, and an optional description. **[owner: confirm]** each.

## Public Review Queue (`/review-queue`)

The public queue was ported from the Eraxty ReviewQ interface, with the owner's confirmed reuse permission. It runs in the visitor frame for visitors and in the participant shell for builders.

- **Order.** The search comes first. A quiet summary follows (the total and the time of the last update). Then the two first-review lanes, Software and Hardware, and the final-check sheet, connected by words that carry the sequence. A daily activity strip separates total verdicts, approved and returned counts. A note says the page shows counts only.
- **Search.** A labelled search field, the existing hint, and a plain statement that both queues are searched. The URL can carry the query (`?q=`), and a slash or Escape shortcut moves focus in and out.
- **Result.** An inset queue ticket with the exact position sentence, the status, the wait and the number of projects ahead, and a native labelled progress element. Copy reports success or failure visibly as well as to screen readers. Several matches invite an exact project number; no match suggests refining the query.
- **Refresh.** The page refreshes every two minutes, cancels its request on leaving, and remembers the previous position so movement is shown on the next visit.
- **States.** Loading keeps the whole pipeline shape and announces once; a missing value is shown as unavailable, not as a zero. A query with no result shows an explicit waiting state. An initial failure shows the error and a reload action. Stale data stays visible with a warning and is not labelled live. Offline with a last snapshot shows a Callout. Matches in the other queue are named.
- **Visitor frame.** Home and Docs in the header with the Accessibility tab. Below the page: "How review works", "Browse the Docs" and "Back to LOADOUT", then the Eraxty credit line.
- **Responsive.** One column in source order below the 700px breakpoint; two columns above it. The activity strip and the search wrap. No page overflow at 320px, including at 200% text.
- **Accessibility.** Headings: Review Queue, Find your project, Review pipeline, then Software, first review; Hardware, first review; Final checks; and Last 24 hours. The retry button is named "Try again".

## Accessibility (all pages here)

- Targets are 44px. Vote buttons were 32px and are 44px now.
- The single focus rule (the global 2px outline).
- Link tabs keep `aria-current="page"`.
- Forced colours: the on-state edge uses the system highlight. Stronger contrast keeps plain borders.
- No motion is added; reduced motion stops the 120ms feedback.
- Text is at least 12px, and 12px is used only for card track labels and table headers.

## Carried from the 11 Dec feel pass, recorded elsewhere

The 11 Dec pass (`explore-loadout-feel`, removed brief, see git history) also changed three things that belong to other records, and they are not re-checked here:

- The track page shows the track's drawing beside its `LV.n` stamp. See [projects.md](projects.md) (track page).
- Project cards on the Projects list show "N M deep" in place of a bare figure, and the first empty state is one sheet. See [projects.md](projects.md).
- An expedition reward with Ore shows the Ore gem before the figure. See [shop-and-money.md](shop-and-money.md).

## Owner questions

1. The Ideas features not ported from Pixl (collaborator roles, hour estimate, image and wanted poster, deleting an idea, a fixed vote, applying without a message, an optional description). **[owner: confirm]**
2. Whether the Review Queue's visitor credit line stays as it is. **[owner: confirm]**
