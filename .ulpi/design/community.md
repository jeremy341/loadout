# Community section (participant platform)

**Status:** Area brief, 15 Dec 2026. Written from the code on this base; where a dated brief disagreed with the code, the code won. The three-tab layout is live. Replaces the Community parts of the Era poster, era-points and participant-release-data briefs (removed; see git history).
**Binds to:** [`docs/design/system/ui-theme.md`](../../docs/design/system/ui-theme.md) (Field Zine: paper sheets, pixel headings, one filled button per screen), the Community Eras rules in the [public roadmap](../../plans/ROADMAP.md), and no shop requests or voting (the shop rule is in [shop-and-money.md](shop-and-money.md)).

## Owner rule (overrides everything else here)

Builders cannot talk to each other. No forum, threads, discussion, comments, replies, chat or direct messages on any Community page, and no links to Slack or any other chat from these pages. A page per event, news note and suggestion is fine; each is read only. A one-line "Team reply" written by staff on a suggestion is not chat.

## Tabs

| Tab | Address | Pages that highlight it |
| --- | --- | --- |
| This Era | `/dashboard/community` | `/dashboard/community`, `/dashboard/community/news`, `/dashboard/community/news/[id]` |
| Events | `/dashboard/community/events` | `/dashboard/community/events`, `/dashboard/community/events/[id]`, `/dashboard/community/show-and-tell/[id]` |
| Leaderboard | `/dashboard/community/leaderboard` | `/dashboard/community/leaderboard` |

- `COMMUNITY_TABS` and the page map `COMMUNITY_PAGE_TABS` in `lib/platform/community.ts` decide which tab a page highlights. A path not in the map highlights no tab.
- Ideas is not a Community tab. The Ideas board is at `/dashboard/ideas`, linked from This Era, and is described in [explore.md](explore.md).
- Each Community page opens with `CommunityHead`: a back link on detail pages only, the title, an optional short lead, the tab row, the sample note where sample data is on screen, then the content. Detail bodies belong on their sheet, not in the page header.

## This Era (`/dashboard/community`)

Layout of 31 December 2026, changed the same day after the owner saw it built. The owner did not like the loose "Your part" block, the two bare lists at the side or the reward levels as a text table, and asked for no "Start a project" button. The Era meter stays the main thing. Sections that are not the goal rows sit on torn paper. Top to bottom:

1. **Sample note**, only with preview figures: one line, "Sample preview" and what is made up.
2. **The Era sheet** (`EraHero`). "This Era", the Era's name, "n more to hit the goal", and "of n Era Points, from everyone". A provisional target adds "Provisional target".
   - The **28-cell meter**, powering on once per page load. The viewer's own points (clamped to the total shown) are drawn in a second colour with a dot screen, at the end of the filled cells.
   - A `?` sticker at the end of the meter.
   - Under the meter, on the left, the **key to the viewer's cells**: the swatch and "n Era Points from your approved hours" (or "No Era Points from your approved hours yet."), then the +10% Ore note. It never says "of those": in the sample preview the total is made up and the viewer's figure is real.
   - On the right, one line that reveals nothing ("Sealed until the owner advances the Era." once ready), then "How Eras work".
3. **Next event** (`NextUp`) beside **Latest power added** (`EraLatest`), from 1100px; one column below that and at 150% and 200% reading size. With no points added, Next event takes the whole row.
   - Next event: the day, the title, the status and UTC time, the RSVP (the only filled button on the page) and the count going (never who). With no event: one plain line and "All events".
   - Latest power added: newest first, each row led by its "+n" figure, then the project and builder. A feed, not a ranking.
4. **Shared goals** (`SharedGoals`, `id="goals"`) beside **News**, the same columns.
   - Goals are not boxed: one row a goal with title, met or end day, the ten-cell bar with its reward marks, and "n of m". Each row opens (`details`) to the text, what it counts, the reward levels and "This goal is closed." The percentage is not shown; screen readers still hear it.
   - **Reward levels, labelled provisional**, are stops down one line. Each stop is its threshold; the line fills up to the goal's current figure. A reached stop is a stuck-on torn stamp and says "Reached"; one ahead is a dashed slot, like the sealed `?`, and says "n to go" ("Not reached" once the goal is closed).
   - News: the latest two titles with their days, then "All news".

Goal, news and next-event titles use the body font, not the pixel heading font, so they stay readable at row size.

### Effects, borrowed from the sidebar

- The Era sheet carries the sidebar's **dot screen** (`SideDots`): dots on its free right side that lean away from the pointer. Drawn once and still under paused or reduced motion.
- A goal, news or latest-power row under the pointer or keyboard focus shows a faint **torn tag**, as an unvisited sidebar link does. An **open goal** wears the full tag, as the current page does.
- The `?` and the reached stamps are the same torn sticker, tilted.
- "All news", "All events" and "How Eras work" are **tag buttons** (`Button variant="tag"`): a small torn slip with an arrow, faint at rest and stuck on whole under the pointer or focus.
- All of them are decoration: off for forced colours and strong contrast, and the dots also for Hide extra markings. Text stays on a solid colour, and "Reached" is written out.

### The Era rules

From `lib/platform/era-points-data.ts` and `lib/platform/era-points.ts`:

- The live Era is read from `LOADOUT_ERA_NAME`, `LOADOUT_ERA_STARTED_AT` (an ISO date) and `LOADOUT_ERA_TARGET_POINTS`. If any value is absent or invalid, there is no configured live Era. The environment target is always labelled Provisional.
- The database has no current-Era record. Community goal rows and reviewer VaultLevel rows are not the live Era.
- Only final approved projects count: the approved minutes, the final status-change time, the track, and the owner's current ban state. Points count from the configured start through now. People who are banned are excluded from the current Era. A closed window keeps its closing total, including people banned later.
- Reaching the target shows **"Ready to advance"**. No action, timer or automatic Era change exists. The owner advances the Era when they choose.

### States

| State | Shows |
| --- | --- |
| Configured, below target | The name, the points, the target with the Provisional label, the points remaining |
| Configured, target reached | "Ready to advance" |
| Configured, no approved rows | Zero points, and no latest-contributions section |
| No Era configured, production | "Coming soon. There is no live Era yet." No fixture points, no target, no contribution names |
| No live Era, sample preview | The "Sample preview" callout and the fixture values |
| Database error | The route's error boundary (`community/error.tsx`) and its retry on navigation |

Reviewer: the Community Goals page (`/reviewer/community-goals`) shows the same calculated total and the Provisional target. With no Era configured it says "No live Era yet" and shows no progress figure. Its VaultLevel editing sits below the summary and is not described here.

## News (`/dashboard/community/news`, `/news/[id]`)

- `news`: the notes newest first, one ruled row each, each title linking to its note. No counter before the list.
- `news/[id]`: one note in full as a reading column under a rule, under "Back to News". Its day and author, then the text, with a blank line starting a new paragraph. An unknown id is a 404.
- With no visible handle, the note shows "Team note", a content label rather than an invented author. A visible handle shows "By {handle}". Author IDs and banned handles are never shown.

## Events (`/dashboard/community/events`)

- **Team events.** The database events, planned first and then past, each title linking to `events/[id]`. The next planned event is the one sheet; the rest are ruled rows. A stopped event is not listed.
- **Show & Tell** (`id="show-and-tell"`). A visibly separate section below the team events, holding the sample sessions as ruled rows. Upcoming sessions have no dates; past ones are recaps. The sample note sits in this section, not above the real events. Sign-up is disabled with its sentence: "Showcase sign-up opens with the community release. Nothing here is saved."
- `events/[id]`: one real event, with its kind, status, date and UTC times, body, the count going, the RSVP (the same rules as the list), and a back link, on one sheet: the text, with the facts and RSVP beside it from 900px. A stopped event is a 404. Banned builders' RSVPs are not counted. Only the count is shown, never who is going.
- `show-and-tell/[id]` keeps its own address and carries a "Sample preview" label. Its back link goes to the Show & Tell section.
- Redirects in `next.config.ts`: `/dashboard/community/show-and-tell` goes to `/dashboard/community/events#show-and-tell`, and `/dashboard/community/goals` goes to `/dashboard/community#goals`.

## Leaderboard (`/dashboard/community/leaderboard`)

Approved hours, the weekly and all-time views, with ties shared (1, 2, 2, 4), and no Ore for anyone. The table sits on the page between two rules. It has no Era strip and no sample note, because its numbers are real.

## Shared rules

- Numbers appear once per screen. A figure is not restated in a second sentence on the same page.
- Empty states are one short sentence (on a sheet only when it is all the page holds), with at most one plain link. They do not apologise and do not show a number.
- Every title is a heading at its level. A note or goal title inside a section is level 3.
- Plain text links for navigation inside a page. The page's one filled button is the RSVP.
- No feed of builders, no reposts, no ranking by Era Points, and no Ore on the leaderboard. Suggestions are never shop requests.
- Dates are written with the day, month and year in words. Event times are UTC, and the page says so.
- Rust stays on headings, accents and key figures. The bars are decoration. The figures beside them carry the meaning.
- Outside production, and with `NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW=1`, sample data is on screen. Every preview surface carries a visible "Sample preview" label.

## Code map

| Piece | File |
| --- | --- |
| Tabs and the page map | `app/_components/platform/community/CommunityTabs.tsx`, `lib/platform/community.ts` |
| Page head | `app/_components/platform/community/CommunityHead.tsx` |
| The Era panel | `app/_components/platform/community/EraHero.tsx`, `GoalBar.tsx` |
| Latest power added | `app/_components/platform/community/EraSide.tsx` |
| Next event and shared goals | `app/_components/platform/community/NextUp.tsx`, `SharedGoals.tsx` |
| News list | `app/_components/platform/community/NewsList.tsx` |
| Events and sessions | `app/_components/platform/community/EventCard.tsx`, `EventTimes.ts`, `RsvpButton.tsx`, `SessionRow.tsx` |
| Leaderboard | `app/_components/platform/community/LeaderTable.tsx` |
| Dates in UTC and in words | `app/_components/platform/community/dates.ts` |
| Era points rules | `lib/platform/era-points.ts`, `lib/platform/era-points-data.ts` |
| Data reads | `lib/platform/community-data.ts` |
| Styles | `app/_components/platform/community.css`, `community-era.css`, `era-poster.css` |
| Redirects | `next.config.ts` |
