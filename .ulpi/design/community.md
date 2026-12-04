# Community section (participant platform)

**Status:** four-tab redesign, owner-approved contract of 3 December 2026. Read-only: builders cannot talk to each other here.
**Binds to:** [`docs/design/system/ui-theme.md`](../../docs/design/system/ui-theme.md) (Field Zine: paper sheets, pixel headings, one filled button per screen), plan 11 (Community Eras), plan 02 (no shop requests or voting).

## Owner rule (overrides everything else here)

Builders cannot talk to each other. No forum, threads, discussion, comments, replies, chat or direct messages on any Community page, and no links to Slack or any other chat from these pages. A page per event, news note and suggestion is fine; each is read only. A one-line "Team reply" written by staff on a suggestion is not chat.

## Four tabs

| Tab | Address | Pages that highlight it |
| --- | --- | --- |
| This Era | `/dashboard/community` | `/dashboard/community`, `/news`, `/news/[id]` |
| Events | `/dashboard/community/events` | `/events`, `/events/[id]`, `/show-and-tell/[id]` |
| Leaderboard | `/dashboard/community/leaderboard` | `/leaderboard` |
| Suggestions | `/dashboard/community/ideas` | `/ideas`, `/ideas/[id]` |

- The tab a page highlights comes from one explicit page-to-tab map (`COMMUNITY_PAGE_TABS` in `lib/platform/community.ts`), covered by unit tests. A path not in the map highlights no tab.
- "Suggestions" is a label change only. The address stays `/ideas`. The Explore "Ideas" board (`/dashboard/ideas`) is separate and unchanged.
- Each Community page opens with `CommunityHead`: back link (detail pages only), title with an optional short lead, the tab row, the sample note when the page shows sample data, then the content. Detail bodies belong on their sheet, not in the page header.
- The sample note (`CommunitySampleNote`) appears only where sample data is on screen: This Era, the Show & Tell section and its session pages, and the Suggestions pages. Its words: "Sample Era numbers, suggestions and sessions. Closed beta."

## This Era (`/dashboard/community`)

In order, top to bottom:

1. **The Era** (`EraHero`): one paper sheet, not six boxes. The current Era and its stage lead two unboxed progress readings (points and days); status and owner confirmation are plain text. Previous/current/next remain an accessible ordered list without separate sheets or repeated step numbers. Keep the previous closed total and example sequence. A link to "How Eras work" sits under the sheet. All figures remain sample numbers.
2. **Next up** and **Shared goals**, top-aligned side by side from the existing 900px breakpoint, stacked on a phone.
   - *Next up*: the soonest team event that is upcoming or happening now: its title (a link to `/events/[id]`), its status word and time in UTC, its body, the count of builders going (never who), and the RSVP button. The RSVP is the only filled button on the page. With no such event: "No team event is planned yet." and a plain link to All events.
   - *Shared goals* (`id="goals"`, the target of the old Goals redirect): the page's lead line, then one sheet per goal with its title, the day it was met or its end day, the body, and a bar with the figures written out beside it. No list counters. A closed goal keeps its place and says it is closed. With no goal: one plain sentence.
3. **News**: the latest two notes as sheets (day, title linking to the note, the start of the text, the author), then a plain "All news" link. With no note: one plain sentence.

## News (`/news`, `/news/[id]`)

- `/news`: the notes newest first, one sheet each, each title linking to its note. No Notes counter before the list.
- `/news/[id]`: one note in full under a back link ("Back to News"), its day and author, then the text with a blank line starting a new paragraph. An unknown id is a 404. When the data returns no visible handle, show "Team note", a content classification rather than an invented author. Available handles retain "By {handle}"; never expose author IDs or banned handles.

## Events (`/events`)

- **Team events**: the real database events, planned first and then past, each title linking to `/events/[id]`. A stopped event is not listed.
- **Show & Tell** (`id="show-and-tell"`): a visibly separate section below the team events, holding the sample sessions (upcoming sessions have no dates; past ones are recaps). The sample note sits in this section, not above the real events. Sign-up stays disabled with its sentence: "Showcase sign-up opens with the community release. Nothing here is saved."
- `/events/[id]`: one real event: kind, status, date and UTC times, body, the count going, the RSVP (the same rules as the list), and a back link. A stopped event is a 404. Banned builders' RSVPs are not counted. Only the count is shown, never who is going.
- `/show-and-tell` is gone: it redirects to `/events#show-and-tell`. `/show-and-tell/[id]` stays, and its back link goes to `/events#show-and-tell`.

## Leaderboard (`/leaderboard`)

Unchanged content: approved hours, the weekly and all-time views, ties shared (1, 2, 2, 4), no Ore for anyone. It has no Era strip and no sample note, because its numbers are real.

## Suggestions (`/ideas`, `/ideas/[id]`)

- Title "Suggestions". The lead says suggestions are about the program and the platform. The note after the list says the shop takes no requests and has no voting.
- The same sample board as before: vote counts and statuses (Open, Planned, Built, Declined), most votes first. No filter or sort rows (owner, 3 December 2026): the list is short and each sheet shows its status.
- Upvote buttons are disabled, with the sentence "Voting opens with the community release. Nothing here is saved."
- The one-way "Team reply" on a suggestion is written by staff and read by builders. It is not a thread.
- The sample suggestion about build-along threads is removed; nothing replaces it.

## Content-first polish, 3 December 2026

Reading this as a participant noticeboard in the existing Field Zine identity: paper index tabs, pixel signage and rust ink, with content ahead of explanation. Design variance 4, motion 1, density 5; impact 4, fit 5, feasibility 5, performance 5, consistency risk 1. No new artwork, fonts, palette, motion, dependencies or shared-component changes.

- Events retain Planned/Past headings and the two-column event/date anatomy. Put the RSVP helper after planned events, and describe counts rather than identities. Show & Tell keeps its sample line beside the sample sessions.
- Event, session and suggestion details use one paper article containing unboxed facts, body and applicable action or staff reply. Keep existing headings and back links. Session recaps list showcases without a repeated showcase count; track labels use `--tk-ink` inside the existing `data-track` context.
- Suggestions have no filter or sort rows. Nothing repeats the introduction above the list; place the no-shop and voting explanation after the list. There is no result count as a status announcement, not a visible counter. Empty states and query/back/refresh behavior stay.
- Disabled Upvote and Offer a showcase use the shared muted, dashed, opaque disabled style; remove the local foreground override. Do not alter shared button CSS.
- Leaderboard keeps its real empty state or approved-hours snapshot, weekly/all-time links, semantic table and focusable local horizontal scroll. No fabricated populated state, track filters, Era ranking or Ore.
- Preserve 44px controls, global keyboard focus, forced colours, strong contrast, reduced/paused motion, enlarged reading size and both themes. Use existing breakpoints only. Long text wraps; the page never scrolls horizontally at 390px or 320px.
- Verify all requested pages on the existing localhost:3001 server with read-only browser checks: screenshots, first-content position, overflow, focus, filters, back links, disabled controls and axe. Never RSVP, vote, submit forms, start/restart the server, build or run E2E specs. Update Community assertions only for intentional contract changes. Run typecheck, lint, unit tests and design-debt; report pre-existing failures and unverified states.

## Shared rules

- Numbers appear once per screen. A figure is not restated in a second sentence on the same page.
- Empty states are one short sentence on one sheet, with at most one plain link. They do not apologise and do not show a number.
- Every title is a heading at its level; a note, event or goal title inside a section is level 3.
- Plain text links for every navigation inside a page. The page's one filled button is the RSVP.
- No feed, no reposts, no ranking by Era Points, no Ore on the leaderboard, and suggestions are never shop requests.
- Dates are written with the day, month and year in words. Times on events are UTC and say so.
- Rust stays on headings, accents and key figures. The bars are decoration; the figures beside them carry the meaning.

## Code map

| Piece | File |
| --- | --- |
| Tabs and the page map | `app/_components/platform/community/CommunityTabs.tsx`, `lib/platform/community.ts` |
| Page head | `app/_components/platform/community/CommunityHead.tsx` |
| The Era | `app/_components/platform/community/EraHero.tsx` |
| Next up | `app/_components/platform/community/NextUp.tsx` |
| Shared goals and the goal bar | `app/_components/platform/community/SharedGoals.tsx`, `GoalBar.tsx` |
| News list | `app/_components/platform/community/NewsList.tsx` |
| Dates in UTC and in words | `app/_components/platform/community/dates.ts` |
| Styles for This Era and News | `app/_components/platform/community-era.css` |
| Styles for the Era figures, Events, Show & Tell, Suggestions and Leaderboard | `app/_components/platform/community.css` |
| Data reads | `lib/platform/community-data.ts` |
| Redirects | `next.config.ts` (goals to `/dashboard/community#goals`; show-and-tell to `/dashboard/community/events#show-and-tell`) |
