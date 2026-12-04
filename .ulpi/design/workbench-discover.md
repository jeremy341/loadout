# Workbench stage: Explore, Ideas, Community and the visitor Review Queue

Date: 27 Nov 2026. Branch `wb/discover`. Binds to `.ulpi/design/DESIGN.md` and `docs/design/system/design-system.md` (the Participant platform section for this area is updated in the same change). Owner decisions applied: D1 (the locked system may change with the doc), D5 (Community owns idea browsing; Explore links to it), D6 (16px reading, 12px floor), D7 (2px radius on inputs only).

Skills loaded for this stage: frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations. `svg-design`, `pixel-art-sprites` and `Pixel Art Animator` were not used (no new glyph or sprite). Motion here is feedback only (120ms, off under reduced motion).

Design read: a quiet field-manual workbench. Discover pages are lists of things to read and choose from, so they get one page header, text tabs, dividers instead of frames, and one navigating-card idiom. Brand stays in the shell, not here.

## Scope (routes and behaviour unchanged)

- Explore: `/dashboard/explore` (search, track filter, Saved, infinite feed, script-free Load more link), `/dashboard/explore/[id]` (public project; only its opening notice and shared styling move, the project head and journal belong to the project feature), and the Builders and Ideas tab row.
- Ideas: `/dashboard/ideas` and `/dashboard/ideas/[id]`, the live builder idea board (vote, apply, share, accept or decline). It is not redirected and is not the static Community ideas page.
- Community: hub, Show and tell (+ session), Ideas (+ idea), Leaderboard, Goals, News, Events.
- Visitor Review Queue: `/review-queue`, visitor frame and signed-in frame.
- Not touched: `app/docs`, `docs.css`, project detail, Shop, Profile, Settings, the shell.

## User flows

1. Builder opens Explore: header, Builders/Ideas tabs, one search, a track row with Saved, then a grid. A card is one target: cover, title, two lines, author, entry count, time. Kudos and Save stay separate controls above the card link.
2. Builder opens Ideas from the Explore tab: share, filter by Open/Taken/Closed, vote Up/Down, apply, open detail.
3. Builder opens Community: Era block, then a card grid to Show and tell, Ideas, Leaderboard, Goals, News and Events. Each sub-page has the text tab row (Overview first), the one-line Era strip, and its own list.
4. Visitor opens the Review Queue: search first, a quiet summary, the waiting list with a Software/Hardware switch, then those who passed first review.

## States

- Explore: empty (no projects / no match / no saved / no saved match), loading more (button busy), error (inline error, Try again), script-free (Load more is a link). Count line is a live status.
- Ideas: empty per status, vote pending (buttons aria-disabled), vote error under the score, apply and share forms with server error in a live Callout, application accepted or declined, share limit note.
- Community: empty lists keep the honest copy; RSVP going/not going/closed; disabled Upvote and Offer a showcase stay readable and the page says why.
- Review Queue: loading, offline with or without a last snapshot (Callout), no match, match in the other queue, copy link status.
- Sample data: ONE short chip under the header on every Community page ("Sample Era, ideas and sessions. Closed beta."), not a banner.

## Responsive and accessibility

- Checked at 320, 390, 700, 900, 1440. Grid: 1 column, 2 from 640px, 3 from 1000px. Community hub cards: 1 column, 2 from 640px, 3 from 1000px. No horizontal scroll. Targets 44px (vote buttons were 32px: now 44px).
- One focus rule (global). Link tab rows keep `aria-current="page"`; the sort row on Community Ideas moves from `aria-current="true"` to `"page"` with the rest. Disabled controls keep full contrast. Forced colours and reduced motion unchanged. Cards have no hover lift: cursor, border and title colour response, plus a direction arrow.
- Text under 13px: nothing under 12px; the 12px floor is used only for the card track label and table headers. Measured share of words under 13px: UNMEASURED (no script run).

## Acceptance criteria

1. Explore, Ideas, Community and the Review Queue use PageHeader, Tabs/SegmentedControl, Button, Field, Callout, EmptyState and Status from `components/ui` instead of ad-hoc markup.
2. No frame around a list, table or goal on Community; no hatching, ruler, quarter-mark, uppercase-signage or hard-shadow-lift decoration in this area.
3. `explore.css`, `ideas.css` and `community.css` are token-only, smaller than before, and the Explore, Ideas and Community hunks are removed from `minimal.css`, `platform.css` and `page-polish.css`.
4. Community no longer imports `expeditions.css`.
5. Every route above is reachable and behaves as before (specs updated, not weakened).
6. `design-debt` counts for the touched files fall; none rise.

## Not covered

Docs-inside-platform chrome (docs layout, `docs.css`), the project head and journal of the public project page, a manual screen-reader pass, visual baselines.
