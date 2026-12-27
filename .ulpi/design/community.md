# Community (participant platform)

**Status:** Area brief, 27 Dec 2026. Replaces the three-tab layout (This Era, Events, Leaderboard) with one page.
**Binds to:** [`docs/design/system/ui-theme.md`](../../docs/design/system/ui-theme.md) (Field Zine: paper sheets, pixel headings, one filled button per screen), the Community Eras rules in the [public roadmap](../../plans/ROADMAP.md), and no shop requests or voting (the shop rule is in [shop-and-money.md](shop-and-money.md)).

## Owner rule (overrides everything else here)

Builders cannot talk to each other. No forum, threads, discussion, comments, replies, chat or direct messages on Community, and no links to Slack or any other chat from it. A one-line "Team reply" written by staff on a suggestion is not chat.

## What the page is for

What builders are doing together. The one main thing is the Era: a shared total and how far it is from the goal. Under it, what can be acted on (the next events), what the team has said (news) and who is putting in hours (leaderboard). One page, no tabs, no detail pages.

## Layout (`/dashboard/community`)

One column, at most 960px. Only the Era is a sheet of paper. Every other part sits on the page under a rule, with its name in a 200px column on the left from 900px (the Edit page's layout); one column below that and at 150% and 200% reading size.

1. **The Era** (`EraHero`), a paper sheet. "This Era", the Era's name large, "n more to hit the goal" or "Ready to advance", the points against the target ("Provisional target" when it is one), a 28-cell meter, the viewer's own Era Points when a live Era is configured, and "How Eras work". The cells light once per page load (off under reduced or paused motion). With no Era: "Coming soon. There is no live Era yet." Sample figures say "Sample preview" on the sheet itself.
2. **Shared goals** (`SharedGoals`, `id="goals"`). Only when there is a goal other than the Era's own. Ruled rows: title, met or end day, body, bar with figures, reward levels.
3. **Events** (`EventList`, `id="events"`). Upcoming and running events only, soonest first. Each row: the day as a large figure, title, kind, UTC time, count going (never who), body, RSVP. The first event the builder has not joined has the filled button. With none: "No event is planned yet."
4. **News** (`NewsList`, `id="news"`). The three newest notes in full: title, day, author, text. Older notes are inside "Earlier notes". With none: "No news yet."
5. **Leaderboard** (`Leaderboard`, `id="leaderboard"`). "This week" and "All time" (`?range=all`), a table of rank, builder and Hackatime hours that scrolls inside itself past about eight rows, and the snapshot's day. With no rows: one line that links to Settings.

Each event row has `id="event-{id}"` and each note `id="news-{id}"`.

## Removed, and why

| Removed | Why |
| --- | --- |
| The tab row, and the Events and Leaderboard pages | Each held one short list. One page shows all of it. |
| Event pages | The row already shows everything the page did. |
| The News page and note pages | Notes are a few lines; they are read where they are listed. |
| Past events | Nothing to do with one. |
| Show & Tell sessions and their pages | Sample data only, and sign-up was disabled. A real Show & Tell is an event and is listed under Events. |
| "When the goal is hit" sealed box | It said nothing. |
| "Latest power added" | Explore already lists approved projects, and the feed was empty. |
| The +10% Ore line and "Start a project" | The bonus is not built. New projects start from Projects. |
| "Ideas" link | Ideas is a tab under Explore. |
| Depth column | One metre per hour, so it repeated the hours. |
| Sample "Your part" | A real figure beside sample totals reads as part of them. |

Old addresses redirect permanently (`next.config.ts`): `events`, `events/[id]`, `news`, `news/[id]`, `leaderboard`, `show-and-tell`, `show-and-tell/[id]` and `goals` go to their part of the page; `ideas` goes to `/dashboard/ideas`. A leaderboard `?range=all` is kept.

## The Era rules

From `lib/platform/era-points-data.ts` and `lib/platform/era-points.ts`:

- The live Era is read from `LOADOUT_ERA_NAME`, `LOADOUT_ERA_STARTED_AT` (an ISO date) and `LOADOUT_ERA_TARGET_POINTS`. If any value is absent or invalid, there is no configured live Era. The environment target is always labelled Provisional.
- The database has no current-Era record. Community goal rows and reviewer VaultLevel rows are not the live Era.
- Only final approved projects count: the approved minutes, the final status-change time, the track, and the owner's current ban state. Points count from the configured start through now. People who are banned are excluded from the current Era. A closed window keeps its closing total, including people banned later.
- Reaching the target shows **"Ready to advance"**. No action, timer or automatic Era change exists. The owner advances the Era when they choose. No earlier or next Era is named.

Reviewer: the Community Goals page (`/reviewer/community-goals`) shows the same calculated total and the Provisional target.

## Shared rules

- Numbers appear once per screen.
- Empty states are one short sentence with at most one plain link.
- Titles are headings: the part name is level 2, an event, note or goal title level 3.
- No feed of builders, no reposts, no ranking by Era Points, and no Ore on the leaderboard.
- Dates are written with the day, month and year in words. Event times are UTC, and the page says so.
- The leaderboard counts Hackatime hours (the nightly snapshot), not approved hours. It shows only builders who turned stats on.
- Outside production, and with `NEXT_PUBLIC_LOADOUT_SAMPLE_PREVIEW=1`, the Era shows sample figures when no live Era is configured, labelled "Sample preview".

## States, keyboard and motion

- Database error: the route's error boundary (`community/error.tsx`).
- RSVP is a form button; its name says whether pressing it joins or leaves. An error from the action shows under it.
- "Earlier notes" is a native `details`. The leaderboard's scroll area is a named, focusable region.
- The only motion is the meter's power-on.

## Acceptance

- One page, one level-1 heading, no tab row, no sideways scroll at 320, 375 and 390px.
- At most one filled button.
- No axe violations (WCAG 2.2 AA) at 1440 and 390 in both themes.
- Every removed address lands on the page.

## Code map

| Piece | File |
| --- | --- |
| The page | `app/(platform)/dashboard/(shell)/community/page.tsx` |
| The Era sheet | `app/_components/platform/community/EraHero.tsx` |
| Goals | `app/_components/platform/community/SharedGoals.tsx`, `GoalBar.tsx` |
| Events | `app/_components/platform/community/EventList.tsx`, `EventTimes.ts`, `RsvpButton.tsx` |
| News | `app/_components/platform/community/NewsList.tsx` |
| Leaderboard | `app/_components/platform/community/Leaderboard.tsx` |
| Dates | `app/_components/platform/community/dates.ts` |
| Rules and reads | `lib/platform/community.ts`, `community-data.ts`, `era-points.ts`, `era-points-data.ts` |
| Styles | `app/_components/platform/community.css` |
| Redirects | `next.config.ts` |
