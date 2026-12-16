# Community section (participant platform)

**Status:** Area brief, 15 Dec 2026. Written from the code on this base; where a dated brief disagreed with the code, the code won. The three-tab layout is live. Replaces the Community parts of the Era poster, era-points and participant-release-data briefs (see the [README](README.md) index).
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

The layout is the 5 December 2026 owner-approved arrangement. Top to bottom:

1. **The Era panel** (`EraHero`). One paper sheet: "This Era", the Era's name, "n more to hit the goal", and "of n Era Points, from everyone". A provisional target adds "Provisional target". A **28-cell meter** fills with the Era's points. The cells light once per page load, 120ms each with a 45ms step from 150ms, so the last cell lands under 1.5 seconds. The power-on is off under reduced motion and paused motion. No earlier Era, next Era or stage count appears anywhere.
2. **Side column** (`EraSide`). Beside the Era panel:
   - **Your part.** The viewer's Era Points from approved hours, the +10% Ore note, and a "Start a project" button.
   - **When the goal is hit.** A sealed box that reveals nothing (`?` mark). Its copy must not name what the goal opens.
   - **Latest power added.** The three projects that added Era Points most recently, newest first. It is a feed, not a ranking.
3. Links: "How Eras work" and "Ideas" (`/dashboard/ideas`).
4. **Next up** (`NextUp`) and **Shared goals** (`SharedGoals`, `id="goals"`, the target of the old goals redirect), top-aligned side by side from the 900px breakpoint, stacked on a phone.
   - *Next up:* the soonest team event that is upcoming or happening now. Its title links to the event, with its status word and its time in UTC, its body, the count of builders going (never who), and the RSVP. The RSVP is the only filled button on the page. With no such event: "No team event is planned yet.", and a plain "All events" link.
   - *Shared goals:* one sheet per goal with its title, the day it was met or its end day, the body, and a goal bar (`GoalBar`) with the figures written out beside it. A closed goal keeps its place and says it is closed. The Era's own goal is not repeated here, because the meter already shows it. With no goal: one plain sentence.
5. **News.** The latest two notes as sheets, then "All news". With no note: "No news yet. The team writes a note here whenever there is something to tell builders."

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
| Configured, no approved rows | Zero points, and an empty latest-contributions line |
| No Era configured, production | "Coming soon. There is no live Era yet." No fixture points, no target, no contribution names |
| No live Era, sample preview | The "Sample preview" callout and the fixture values |
| Database error | The route's error boundary (`community/error.tsx`) and its retry on navigation |

Reviewer: the Community Goals page (`/reviewer/community-goals`) shows the same calculated total and the Provisional target. With no Era configured it says "No live Era yet" and shows no progress figure. Its VaultLevel editing sits below the summary and is not described here.

## News (`/dashboard/community/news`, `/news/[id]`)

- `news`: the notes newest first, one sheet each, each title linking to its note. No counter before the list.
- `news/[id]`: one note in full, under "Back to News". Its day and author, then the text, with a blank line starting a new paragraph. An unknown id is a 404.
- With no visible handle, the note shows "Team note", a content label rather than an invented author. A visible handle shows "By {handle}". Author IDs and banned handles are never shown.

## Events (`/dashboard/community/events`)

- **Team events.** The database events, planned first and then past, each title linking to `events/[id]`. A stopped event is not listed.
- **Show & Tell** (`id="show-and-tell"`). A visibly separate section below the team events, holding the sample sessions. Upcoming sessions have no dates; past ones are recaps. The sample note sits in this section, not above the real events. Sign-up is disabled with its sentence: "Showcase sign-up opens with the community release. Nothing here is saved."
- `events/[id]`: one real event, with its kind, status, date and UTC times, body, the count going, the RSVP (the same rules as the list), and a back link. A stopped event is a 404. Banned builders' RSVPs are not counted. Only the count is shown, never who is going.
- `show-and-tell/[id]` keeps its own address and carries a "Sample preview" label. Its back link goes to the Show & Tell section.
- Redirects in `next.config.ts`: `/dashboard/community/show-and-tell` goes to `/dashboard/community/events#show-and-tell`, and `/dashboard/community/goals` goes to `/dashboard/community#goals`.

## Leaderboard (`/dashboard/community/leaderboard`)

Approved hours, the weekly and all-time views, with ties shared (1, 2, 2, 4), and no Ore for anyone. It has no Era strip and no sample note, because its numbers are real.

## Shared rules

- Numbers appear once per screen. A figure is not restated in a second sentence on the same page.
- Empty states are one short sentence on one sheet, with at most one plain link. They do not apologise and do not show a number.
- Every title is a heading at its level. A note, event or goal title inside a section is level 3.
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
| The side column | `app/_components/platform/community/EraSide.tsx` |
| Next up and shared goals | `app/_components/platform/community/NextUp.tsx`, `SharedGoals.tsx` |
| News list | `app/_components/platform/community/NewsList.tsx` |
| Events and sessions | `app/_components/platform/community/EventCard.tsx`, `EventTimes.ts`, `RsvpButton.tsx`, `SessionRow.tsx` |
| Leaderboard | `app/_components/platform/community/LeaderTable.tsx` |
| Dates in UTC and in words | `app/_components/platform/community/dates.ts` |
| Era points rules | `lib/platform/era-points.ts`, `lib/platform/era-points-data.ts` |
| Data reads | `lib/platform/community-data.ts` |
| Styles | `app/_components/platform/community.css`, `community-era.css`, `era-poster.css` |
| Redirects | `next.config.ts` |
