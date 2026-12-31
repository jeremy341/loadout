# Reviewer site: changes to the copy of Pixl's internal dashboard

Source: `references/pixl/apps/internal-dashboard`. The copy was made from Pixl commit `1468ba6942b13add1ac50e1319541a033ee1df38`, which is kept here as the port source (history). That copy is MIT, see `PIXL-LICENSE.md`. The current Pixl pin is `ac9f0b46ac594be3a7fd712851408311662ce544` (hackclub/pixl main, 13 Dec 2026). The plan is
`.ulpi/design/reviewer-pixl-port.md`. Re-run `node reviewer-dash/scripts/copy-from-pixl.mjs` to copy again; `--list` shows the file closure
without copying. Files in `ADJUSTED.txt` are never overwritten.

## 1. Mechanical changes the copy script makes (everything else in a copied file is Pixl's, byte for byte)

| Change | Where | Why |
| --- | --- | --- |
| `@/lib/`, `@/components/`, `@/app/_components/`, `@/app/_ui/`, `@/app/_generated/`, `@/app/actions` become `@/reviewer-dash/...` | every copied `.ts` and `.tsx` | the copy lives outside `app/` |
| CRLF line endings become LF | every copied text file | Pixl's checkout here carries CRLF and its own tests search for `"\n"` |
| Phantom Sans `@font-face` rules removed, and `"Phantom Sans"` dropped from font stacks | `app/_ui/admin.css` | a brand font the MIT licence does not cover; the body stack is the system one |
| test path `../app/review/[id]/page.tsx` becomes `../../app/(reviewer)/reviewer/review/[id]/page.tsx` | `lib/githubRepoOwner.test.ts` | the desk page lives in the route tree here |
| `https://pixl.hackclub.com/shop/keyboard.webp` becomes `https://loadout.invalid/shop/keyboard.webp` | `lib/safeUrl.test.ts` | the config's site address is a placeholder (below) |

The route files go to `app/(reviewer)/reviewer/<same path as Pixl's app/>` (`review/(tabs)/**`, `review/[id]/**`, `review/hardware`, and the
Overview `page.tsx`). Pixl's `app/globals.css` is not copied: its `@import "tailwindcss"` would load the reset twice (landing already loads
it in `app/loadout.css`); its other rules are in `reviewer-dash/app/reviewer-root.css`.

## 2. Hand-written files (the adapters), listed in `ADJUSTED.txt`

| File | Replaces | State |
| --- | --- | --- |
| `lib/db.ts` | `lib/db.ts` (Postgres) | Types copied from Pixl. Implemented over sample data: queues (`listShippedProjects`, `listShippedQueueCached`, `listSecondReviewProjects`, `listReviewedProjects`, `listSpotCheckProjects`, `listProposedBanProjects`), counts, `getProject`, `listReviewAudits`, `listReviewAuditsForProject`, `getFirstPassAuditNote`, `listProjectNotes`, `listCollaboratorsForProject`, `collaboratorsByProject`, `firstPassAccess`, `nextReviewId`, `annotateClaims`, `lifetimeRe`, staff settings, guidelines acknowledgement, overview numbers. Honest empties: `listRobertReviews`, `payoutTotalsBySlackId`, `getPixelFlowSeries`, `listViolations`. `db` is `sample/query.ts`, a read-only stand-in for Pixl's builder. |
| `lib/sample/index.ts` | n/a | Pixl-shaped rows built from `lib/platform/review*.ts` (ids are ship numbers: sh-2043 is 2043). |
| `lib/sample/store.ts` | n/a | In-memory changes (claims, verdicts, notes, journal approvals, holds). Per process, empty after a restart. |
| `lib/guard.ts`, `lib/session.ts` | `lib/guard.ts`, `lib/session.ts` | Over `readViewer` and `lib/reviewer/access.ts`. `AdminAccess` has Pixl's shape; `session.slackId` is the sample reviewer handle. No role is a plain 404. |
| `app/actions.ts` | `app/actions.ts` | Same names and call shapes for the review area. Runs Pixl's input rules, writes only to the sample store. Robert and grant actions were removed (no callers). Airtable and Pixo have no actions here. |
| `lib/slack.ts`, `lib/hackatime.ts`, `lib/commits.ts`, `lib/bom.ts`, `lib/fraudy.ts`, `lib/crypto.ts`, `lib/ysws.ts`, `lib/operations.ts`, `lib/operationsReview.ts`, `lib/reviewGrants.ts`, `lib/aiReview.ts` | the same modules | Types copied from Pixl. No network, no key. Hackatime and commits answer from the sample ship's evidence. |
| `app/_generated/config.ts` | Pixl's generated config | Copy with the name, launch date and addresses replaced by placeholders (`loadout.invalid`). The economy maths (tiers, RE, pixels) is Pixl's and is only here so `ReviewForm` renders. |
| `app/reviewer-root.css` | `app/globals.css` | Pixl's global rules scoped to `.reviewer-root`, plus resets for the landing app's element rules that would reach the dashboard (heading faces, button focus ring, `svg { width: 100% }` which overrides the icon size attributes). |
| `app/_ui/ThemeBridge.tsx`, `ThemeToggle.tsx` | Pixl's `<html data-theme ...>` attributes | Sets Pixl's `data-theme` etc. from the site's `data-display-theme` (light or dark) and the staff settings; a plain ghost button switches the site theme. |
| `app/(reviewer)/reviewer/layout.tsx` | `app/layout.tsx` | Pixl's shell (top bar, nav, command palette, tooltips) without `<html>` and `<body>`; no Pixl logo, no log-out form, no confetti; one "Sample data" line. |

- `app/api/review/pending`, `app/api/projects/[id]/{commits,commits/[sha],readme}`, `app/api/search` and `reviewer-dash/lib/apiGuard.ts`: Pixl's JSON endpoints that
  the copied components call, answering from sample data, on the review host, for staff only.
- The copy script also swaps the HURT fraud tool address (`https://hurt-xi.vercel.app`) for `about:blank#`, so no frame loads a third-party page.

Other files changed outside the copy:

- `eslint.config.mjs`: for `reviewer-dash/**`, the review routes and the Overview, the React Compiler rules `react-hooks/purity`, `set-state-in-effect`,
  `immutability`, `refs` and `react/no-unescaped-entities` are off. They flag patterns in Pixl's code that work. Every other file keeps them.
- `package.json`: `reviewer-dash/lib` and `reviewer-dash/app/_ui` added to the `test` script; packages added (see below).
- `lib/reviewer/host.ts` and its test: `/review/sh-2043` and `/ship/sh-2043` redirect (308) to `/review/2043`.
- `lib/reviewer/nav.test.ts`, `lib/reviewer/proxy.test.ts`: follow the new paths; the page-vs-nav check also reads `requirePage`, and skips Pixl's
  own pages (they carry Pixl's rules: a reviewer opens the page and it checks owner or final reviewer itself).

Packages added to `apps/landing`: `@hackclub/icons` 0.2.2 (BSD-3-Clause, Hack Foundation), `motion` 14.14 (MIT), `d3-scale` and `d3-shape` and `d3-array` (ISC),
`clsx` (MIT), `tailwind-merge` (MIT), and the `@types/d3-*` packages (MIT). Not needed by the copied code and not installed: `recharts`,
`@number-flow/react`, `postgres`, `sharp`.

## 3. Things the adjustment pass has to deal with (seen while making it run; not changed)

Words and brands
- "Pixl", "pixels", "player", "Slack", "Robert", "Telescreen", "Airtable", "Hack Club" in visible text: the Overview ("Everything happening across Pixl"), the
  review form ("sends this to Robert", "Approve & credit pixels", RE/h and `T1 Spark` tiers from Pixl's economy), the first-pass and final-pass copy on the desk,
  the Telescreen button on Spot check, the built-in macros (`/ai`, `/fraud`, `/readmeai`, `/badreadme`: "heyy :hii:" tone), the guidelines (Hack Club's YSWS guidelines text).
- Page titles and the nav: Pixl's hrefs (`/projects`, `/players`, `/pixels`, `/sidequests`, `/story`, `/fulfillment`) do not match LOADOUT's other pages; the
  badge counts other than Review are 0.
- The sample double-dip against another LOADOUT ship (2056) falls through to Pixl's generic "Double dipped with another YSWS" banner.
- External links that open only on a click: Telescreen (Spot check), Fraudy and Slack profile links on the desk.
- `<title>` is "LOADOUT Dashboard"; check `Review - LOADOUT Dashboard` for the tabs.

Product rules
- One track per project is not shown (the ship carries one `T1 Spark` tier chip from Pixl's economy). Needs the one-track line and the `/track` reason chip.
- Four quality dimensions, Ore, Track XP, age 13 to 18, Research Mode, Lapse and journals every 8 hours are not in the form.
- Pixl-only: Beacon, Trials, Blackout, funding (a fixed $40 on every hardware ship), `Mark Beacon`, Fraud reviews tab, Robert submit and resend, level and tier regrade.

Honesty
- Controls without a connected service must say that no change occurred. The reviewer action audit below updates the cutoff action and removes the unused Robert and food-grant exports. Airtable remains a stub where it is exposed.
- The line under the top bar only says that each page names its own data source. The notice that says what is saved and what is sample sits in each page header (`app/_ui/DataScopeNote.tsx`, rules in `app/_ui/dataScope.ts`), because Operations, bans and reports, events and forms, feature flags and ship reviews write to the database while the rest is in-memory sample data. Change a page's source and its rule together.

Layout and platform
- On a 390 px screen the page scrolls sideways by 156 px (the top nav row is wider than the screen). That is Pixl's own nav; V pass.
- Light and dark both work; the light/dark button is mine (Pixl has none in the bar).
- The landing app's decoration script puts `style="caret-color: transparent"` on inputs before React hydrates, so the dev console shows one hydration
  warning per page with a form. It is not from the copy; it appears on any page with an input.
- The pages of the other reviewer groups (people, moderation, content, fulfilment, operations) and `review/macros`, `pay`, `erasure`, `age-exceptions` are still the
  hand-built ones and now render inside Pixl's shell without their old stylesheet. They are replaced by P1 to P4.
- `CommandPalette` fetches `/api/search`, which does not exist here; the search shows pages only.
- The Spot check tab lists ships the sample marks `spot-check`; Pixl's "fraud review" queue (`/review/fraud-reviews`) is always empty.

## 4. Old hand-built review files that nothing imports any more (for the lead's cleanup)

No importer found by a text search, so likely safe to remove once the lead agrees:
`app/_components/reviewer/ReviewDesk.tsx`, `app/_components/reviewer/people/ActionRail.tsx`, `app/_components/reviewer/people/BackLink.tsx`,
`app/_components/platform/review/{GuidelinePages,guidelines-pages,ReviewQueue,SplitBar,VerdictChart}.tsx`,
`app/_components/platform/review/desk/{ActionsTab,DeskNav,DetailTabs,HardwareCard,NotesTab,OverviewTab,OwnerCard}.tsx`,
`app/_components/platform/review/queue/{ClaimPanel,DeskShortcuts}.tsx`,
`app/_components/platform/review/records/{OwnAuditView,PerkProgress,RecordFilters,VerdictsPerDay}.tsx`,
`app/_components/platform/review/verdict/{PipelineStrip,ResubmitNotice,VerdictWorkbench}.tsx`.
`lib/reviewer/**` and `lib/platform/review*.ts` stay: they are the sample data source.

## P2 moderation (bans, reports, violations, notify)

Hand-written: `lib/sample/moderation.ts` (reads, re-exported by the end of `lib/db.ts`), `lib/sample/moderation-data.ts` (rows, types, the in-memory changes), `app/actions-moderation.ts` (re-exported by the end of `app/actions.ts`: `confirmBanProposal`, `rejectBanProposal`, `resolveReport`, `sendNotification`, `searchPlayers`, `PlayerHit`). `listViolations` was an empty stub in `lib/db.ts`; it is removed there and now comes from `sample/moderation.ts`. A decision (ban confirmed or rejected, report resolved or dismissed) is kept per process and shows at once; nothing is sent, no DM, no inbox row. `banIsActive` is P1's.

Edits to copied files
- `app/(reviewer)/reviewer/notify/page.tsx`: the "Sent to N players." flash gets "Sample data. Nothing was saved." after it, so the page never claims a real send.
- `reviewer-dash/app/_components/NotifyForm.tsx`: the preview's Pixl logo image (an image asset the port does not carry) is removed.

For the adjustment pass (seen, not changed)
- Words: "Players flagged by other players", "Bans: every ban ever issued... removes all active bans for that player", "Pixl inbox", "in-game inbox (the [N] menu)", "Meanness likelihood", "OpenRouter or Slack keys are not configured", "No Slack linked / can't DM / No Slack, no DM", `SlackName`, `Banned from Pixl`. Player to builder, Slack to handle, in-game inbox to LOADOUT's own notice area.
- Violations: Pixl's kinds are `chat` and `name` (censored chat, rejected display name). LOADOUT has no live chat, so the sample maps its rule-based violations to `chat` and adds five `name` rows. The page should filter by rule (Kindness, Own work, Privacy, Safety, Spam, Honest hours) as `lib/reviewer/moderation.ts` does.
- Reports: the AI verdict column, the "AI analysis" card and the "chat, last 10h" card are Pixl's. The sample fills verdicts on a third of the reports and invents chat lines. LOADOUT has no chat or model: remove them or reduce to a stub. Reports are about a project or a post in LOADOUT (the sample keeps the title in the reason text).
- Ban lengths: Pixl's ban form offers hours (Moderate.tsx, P1); the LOADOUT policy and `BAN_LENGTH_OPTIONS` use days. Proposals carry `hours`, shown as "336h" style by the page: should read days.
- Two-person rule: LOADOUT requires a second staff member to decide a ban (the proposer cannot decide), Pixl lets any owner. Not enforced in the sample action.
- The Bans tab links the player as `/players/<id>` where the id is `u-<handle>`; check against P1's player route.

## P1 people (admins, players, projects, reviewers, fulfillers)

Hand-written (in `ADJUSTED.txt`): `lib/sample/people.ts` (data functions, re-exported by `lib/db.ts`), `lib/sample/people-data.ts` (rows and the
in-memory team store), `lib/sample/referer.ts` (back to the page a form came from), `app/actions-people.ts` (re-exported by `app/actions.ts`).

Edits to files that are not Pixl copies:
- `lib/sample/index.ts`: `ensureUser` is exported, so the People data can add the builders that have no ship.
- `lib/guard.ts`: `ownerSlackIds()` (the owners in the People sample) and `secondPassSlackIds()` (empty) added, as Pixl's guard has them.
- `app/actions.ts`: `toggleProjectPeak` and the `quiet` helper go back to the page the form came from (the project page), `banProject` honours `returnTo`
  (default `/projects/<id>`), sets only the ban fields (so `unbanProject` restores it) and no longer redirects to `/review`.

Edit to a copied file: `app/(reviewer)/reviewer/fulfillers/[id]/page.tsx` imports `SlackHandle` from `@/app/(reviewer)/reviewer/fulfillment/SlackHandle`
(the copy script left Pixl's `@/app/fulfillment/SlackHandle`).

Sample data: 87 builders (`lib/reviewer/people.ts`, ids `u-<handle>`), 141 projects (87 ships plus 54 drafts and removed ones, added to `PROJECTS` once per
process), the team from the same file (2 owners, 6 reviewers with stats from the review audits, 1 fraud reviewer, 2 helpers, 4 fulfillers), their orders from
`lib/reviewer/fulfilment.ts`, bans, violations and reports from the moderation sample (`lib/sample/moderation-data.ts`).
Pixl has no fulfillers list page (only `/fulfillers/[id]`); the list is on the Team page and `/fulfillment?status=fulfillers`.

What the adjustment pass must change in these pages:
- Words: "Players" (title, nav, mass-action card), "Pixels" stat on the player page (it holds Ore: 10 per approved hour), "In-game name", "Pixo" and "Airtable"
  in the delete-account text, "Pixl" in the reject, ban and payout texts and the notify title placeholder ("Message from the Pixl team"), "Slack member ID",
  "Slack photos" button, "Sync Slack photos", the Reviewer payouts card ("Pixels per approval", "Review Blitz"), "Robert fraud review" card on the project page,
  "Beacon", "Trial", Pixl tier badges (`T1 Spark`), "Hackatime", "Airtable record", "Hack Club HQ" in the correct-hours text, "Pixorpheus bot".
- Remove: Last known positions card and Reset position (game), Bans of the game world wording, Robert card, Airtable card and send buttons, the CSV export link
  (`/api/projects/export` does not exist), the fraud reviewer card and `FRAUD_REVIEW` marker, `AI draft` toggle, edit-submission toggle if not wanted.
- One track per project: the project page has no track chip; add the track and the one-track line.
- Honesty: Airtable, DM and Slack actions answer with a quiet notice, not saved; mass action says "Sample data. Nothing was saved." only in the notice.
- `/pixels?user=` link on the player page and `/reports`, `/violations` links point at pages other groups own.

## P3 content (shop, shop-detail, ideas, events, forms, show-n-tell, community-goals, referrals)

Hand-written (in `ADJUSTED.txt`): `lib/sample/content-data.ts` (types copied from Pixl's `lib/db.ts`, sample rows, the in-memory `content` store),
`lib/sample/content.ts` (the data functions, re-exported by the last line of `lib/db.ts`), `app/actions-content.ts` (the actions, re-exported by the last
line of `app/actions.ts`). Every action checks the owner role and changes only the in-memory store; a restart resets it. `listSidequests` answers an empty
list (Trials are game content): the shop's "Unlock via Trial" box says "No active Trials."

Edits outside the copy: `eslint.config.mjs` gets a block turning the React Compiler rules off for these eight route folders (the existing block only
covered `review/**` and the Overview; `forms/FormEditor.tsx` calls `Date.now()` in render, as Pixl does). No copied page or component was edited.

Sample data: 23 shop items in 8 regions (about 170 rows; Ore prices from `lib/platform/shop.ts`, a 4% regional uplift outside the US on non-grants, a few
regions skipped), 2 personal items, 8 events, 4 forms with 10 submissions (kept, pending, accepted, rejected), 3 Show & Tell rounds (from the community
sessions), 6 vault levels, 40 referrals, 25 ideas (2 removed). Handles are the community leaderboard's and the review ships' builders; the 40 referred
handles are invented.

For the adjustment pass (not changed):
- Unit: Pixl's prices, rewards and event rewards are pixels; the sample numbers are Ore. Every "px", "pixels", "pixel shop", `config.economy.pixelValueUsd`
  (0.1, so the "$ budget" badge on /shop shows Ore x $0.10, not the Ore rate of $0.435 in `lib/reviewer/content.ts`) and "Pixels paid out" must become Ore.
- Words: "players", "in-game", "Pixl shop", "Pixo/Slack" (the Save silently boxes), "DMs them directly", "pixl.hackclub.com/form/*" (Forms description),
  "Restoration Energy" and "Core Vault" (Community Goals; LOADOUT has eras and goals measured in approved hours), "Trophies", "Trials", "Beacon-locked",
  "XP", "Slack ID or exact in-game name" (personal items), "Mystery Merchant" and "Review Blitz" event wording, "idea playground".
- Referrals: the reward tiers, the milestone (83 px every 10th) and the +4 px/h boost are Pixl's numbers kept so the page renders; plans/ROADMAP.md sets no
  referral reward. Replace the sentence with `NO_REWARD_SENTENCE` and remove the amounts, or leave the page showing counts only.
- Shop: regions are Pixl's eight (US, Asia, North America, ...); LOADOUT Ore prices are the same everywhere (plans/ROADMAP.md), so the regional price table
  and the "Regional pricing" page may go. Categories (Grants, Merch, Tech, 3D Printers, Software, Kits, Other) are Pixl's; LOADOUT groups by track and
  kind. Items have no image (no brand assets); the placeholder tile shows. "Edit price in every region" and the CSV upload stay stubs on the in-memory list.
- Events: only Show and Tell exists on the participant side; the five Pixl types are samples. Community goal progress is computed, not counted.
- Forms: the draft question wording is invented. Accepted or rejected DMs nothing.

## P4 operations

Group: Fulfilment (list, `label/[id]`, `airbridge-preview`), Tickets, Operations, Budget, Settings, Stats and Removed. New data and actions are in
`lib/sample/ops.ts` (types, in-memory store, shop-order reads, buyer details, public stats), `lib/sample/ops-data.ts` (rows built from
`lib/reviewer/fulfilment.ts` and the shop catalog), `lib/sample/opsSql.ts` (a stand-in for Pixl's `sql` that answers the Budget modules' six queries
from the sample), `app/actions-ops.ts` (the order actions and `saveStaffSettings`), `lib/tickets.ts`, `lib/operations.ts` (appended), `lib/pixo.ts`,
`lib/pixoCall.ts`, `lib/airtable.ts`, `lib/ticketsApi.ts` and `app/api/tickets/**` (the four endpoints the Tickets page calls). Sample size: 62 shop
orders in every stage (18 new, 9 claimed, 1 ordered, 7 credited, 9 shipped, 12 done, 6 cancelled; 2 flagged over budget; grants included), 46 tickets
(18 open) with threads, 3 helpers, 1 campaign with 15 entries, 92 players and the approved sample projects on the public stats page. An action moves the
order or ticket in the in-memory store (gone after a restart); nothing is saved, sent or credited.

Edits to copied files (all mechanical, nothing else in them changed):

| File | Edit | Why |
| --- | --- | --- |
| `lib/budget.ts`, `lib/budgetPosition.ts` | `import { sql }` from `lib/pgCompat` to `lib/sample/opsSql` | no database; the queries stay Pixl's and are answered from the sample |
| `lib/budgetCash.ts` | `loadCash` (an HCB fetch) and the cached reader removed; `getBudgetCash` returns an invented, reconciled ledger; `HCB_URL` points at `hcb.invalid`; `summarizeCash` and the types are Pixl's | no network |
| `lib/eligibility/ships.ts`, `airbridgeCache.ts`, `shipsSnapshotStore.ts`, `evidence.ts` | `ships.ts` keeps Pixl's type shapes only; its invented sample provider, refresh and cooldown were removed on 10 Dec 2026. `airbridgeCache.ts`, `shipsSnapshotStore.ts` and `evidence.ts` are stand-ins with Pixl's exported names and types (the Airbridge cache, the Postgres snapshot store and the evidence loader); `engine.ts`, `policy.ts`, `format.ts`, `shipsMatch.ts` are untouched, so the funding verdict is still Pixl's pure rules over sample evidence | third-party caches and network |
| `app/(reviewer)/reviewer/operations/page.tsx` | `@/app/operations/actions` to `./actions` | the actions file sits beside the page here |
| `app/(reviewer)/reviewer/fulfillment/airbridge-preview/page.tsx` | `sql` import as above | no database |
| `app/(reviewer)/reviewer/removed/page.tsx` | Pixl logo image and the log-out form removed, `/login` redirect to `notFound()`, the button goes to `/` | no brand art, no login route here |
| `reviewer-dash/lib/guard.ts` | `guardedAction` appended (role check through `requirePage`, no audit row) | Pixl's route files and `operations/actions.ts` call it |
| `reviewer-dash/lib/operations.ts` | the Blackout stand-in now also answers `getOperation`, `listOperations`, `getOperationStats`, `listOperationEntries`, `operationRpc` from one sample campaign. `getBlackoutEntry` and `listBlackoutQueueProjectIds` still answer nothing, so no review desk shows a Blackout section | the Operations page is on the list |
| `eslint.config.mjs` | the React Compiler rules off for the P4 routes, as for the other copied routes | same reason as the existing block |

For the adjustment pass (not changed):
- Unit: Pixl's order prices, the shop economy line ("Redeemed by players ... px"), the fulfiller payout (6 px an item, 2 px a grant), the Budget page
  ("PIXL pixels", "Pixels", "USD equivalent", reviewer earnings in px) and the Operations page are pixels. The sample prices are Ore. `config.economy.pixelValueUsd`
  is Pixl's 0.10, so every "$ budget" next to an order is Ore x $0.10 and not the Ore rate of $0.435 (`lib/reviewer/fulfilment.ts` `oreToCents`); several
  sample orders therefore show "above budget" and the funding verdict reads "Review required". Pick one rate in `config.ts` and the sample follows.
- Stages: Pixl's New, Claimed, Ordered, Credited, Shipped, Done, Cancelled. LOADOUT's own fulfilment page has New, Claimed, Packed, Shipped, Delivered,
  Cancelled. The sample maps Packed to Credited (cost recorded) or Ordered (not yet). Decide which stage names LOADOUT keeps.
- Words: "players" (Redeemed by players, Players tab text, the label page), "Pixl", "Slack" (Slack user ID on the fulfiller and helper forms, the Slack contact button,
  "DM'd to the buyer"), "HCB", "Airtable", "Unified", "Ships", "Airbridge", "Otter", "PIXL entries" (the sync bar and the funding panel), "Pixo is offline", `/pixl-addhelper`,
  "Pixorpheus bot" (Tickets), "Operation Blackout" (the Operations page, create form and nav badge; the sample campaign is named "Sample operation: double Ore
  weekend" but the slug and the "Blackout" badge stay), "Pixl live stats" and "Teenagers building games, getting paid in pixels" (Stats), "Phantom Sans" (a Settings font choice
  that now falls back to the system font), "Hack Club's typeface", the Settings theme names (JetBrains, Cursor, Tokyo Night ... are Pixl's list), "Pixl dashboard" and "Pixl team"
  (Removed), "removed from the team".
- Product rules: LOADOUT has no HCB, Airtable, Unified or Ships. The funding panel, the sync bar, the receipt field ("HCB link") and `/fulfillment/airbridge-preview` are Pixl-only and are
  candidates for removal; Operations (Blackout) is a Pixl-only campaign and the plan lists it under exclusions, so the page may go entirely. The public Stats page is the owner's here; Pixl
  shows it to everyone. A grant order (conference and book grants) uses Pixl's grant flow ("grant link" is an HCB link).
- Honesty: Operations, Budget and Fulfilment need the one "Sample data" line the layout shows; the budget figures (cash, wallets, reviewer earnings, rates) are invented and not LOADOUT's
  decided numbers. [Budget and rate figures removed from this note pending owner review.] Reviewers are paid in Ore (owner, Kernel, 22 Dec 2026, confirming the
  22 Nov 2026 rates: 2 Ore for an approval or a confirmed ban, 1 Ore for a request for changes; lowered by the owner on 30 Dec 2026 to 1 Ore for a first-pass approval or a confirmed ban, 2 for a final approval and 0.5 for a request for changes, with fulfilment at 1.5 per item order and 0.5 per grant). The Budget counts the pay owed as a reserve, and the Pay
  and perks page and the review stats state the rates (`REVIEWER_PAY_TEXT` in `lib/platform/review-rules.ts`).
- Removed: the page only shows to someone with no role and the layout 404s those, so with a role it redirects to `/` and cannot be seen. It renders for nobody here.
- Tickets: the thread, reply and resolve calls work on the sample in memory. Names in a thread are handles, with no avatar.
- Funding/eligibility: no buyer is "Unverified" (every buyer has a confirmed sample project when they have approved hours; 38 orders are Covered, 2 Insufficient, 22 Review required).
- Not seen in a browser (see the report): no dev server was running when this was made.
- `app/(reviewer)/reviewer/projects/page.tsx`: the export link is an `<a download>` (a file download; the `download` attribute keeps the Next link rule quiet, so no disable comment is needed). New route
  `app/api/projects/export/route.ts` answers with a CSV of the approved sample projects (owner, review host only); entry added to `lib/reviewer/route-matrix.ts`.
- `reviewer-dash/app/actions-people.ts` also holds `warnPlayer`, `banPlayer`, `liftBan` (the forms in `Moderate.tsx`), writing to the moderation and content in-memory stores.

## R roles (role model and access levels)

Rules: `.ulpi/design/reviewer-roles.md`. Matrix: `lib/reviewer/route-matrix.ts` (tests in `route-matrix.test.ts`).

| File | What | Why |
| --- | --- | --- |
| `lib/guard.ts`, `lib/session.ts` | Rewritten adapters: `AdminAccess` with all Pixl flags, `requirePage`, `getAccess`, `guardedAction`, `guardedRoute`, `can`, `landingFor` (Pixl's semantics: no role is 404, a wrong role redirects to the person's landing). Team changes made on the Admins page are laid over the viewer's grants. | roles |
| `lib/sample/role-grants.ts`, `app/actions-roles.ts` | Pixl permission strings to LOADOUT grants; the full-queue control. | roles |
| `lib/apiGuard.ts`, `app/api/**` | `reviewApi(name, requirement, fn)` (404 without a role, 403 with a wrong one, review host only); the project routes also 404 a ship outside the viewer's queue; search shows players to owners only. | every API route is guarded |
| `app/_ui/nav.ts` | Removed the Pixels, Trials and NPCs and Story links (no such pages here). | nav only offers pages that exist |
| `app/actions-review.ts` | `authorize()` (queue, self-review, no_review) on every project action; submission edit asks `{ review: "edit_submission" }`. | actions honour the markers |
| `app/_ui/ViewAs.tsx`, `app/(reviewer)/reviewer/layout.tsx` | Development-only "View as" menu; badge count scoped to the viewer's queue. | role preview |
| `review/hardware`, `removed`, `stats` pages | Added the missing `requirePage`. | unguarded pages |
| `review/(tabs)/layout.tsx`, `lib/db.ts` | Queue-scoped counts (`countReviewTabs(kind)`). | hardware-only reviewers never see software counts |
| `_components/ReviewTabs.tsx`, `reviewer-root.css` | Stats, Reviewer log, Audit notes and Guidelines sit under a More button. Ending score is hidden (`ENDING_SCORE_SHOWN`); its code stays. | ten tabs were too many to scan (owner, Dec 2026) |
| `projects/page.tsx`, `projects/[id]/page.tsx` | Queue and stage visibility (`canReadReviewEvidence`), as the desk and search. | Pixl leaves the project pages open to every reviewer |
| `review/[id]/page.tsx` | Read-only notice and no Flagship card for a person set to not review. | no_review |
| `reviewers/[id]/page.tsx` | Full-queue control. | marker had no control |

## A2 adjustment (people and moderation)

Words: player to builder in visible text (routes stay `/players`), Slack id/handle to "handle", in-game name to "Display name", no real-name field, pixels to Ore
(`creditFor`, `ORE_PER_HOUR` from `lib/platform/review.ts`), Pixl/Pixo/Airtable/Robert/Hack Club HQ removed, "Second pass" to "Final reviewer", "Admin" to "Owner",
"Fraud reviewers" to "Integrity reviewers", Beacon to Flagship, AI draft to "prepared draft note", nav, command palette and palette search say Builders
(`app/_ui/nav.ts`, `CommandPalette.tsx` and their tests; the older `lib/reviewer/nav.ts` and `palette.ts` were removed in the shell v2 pass below).

| File | Change |
| --- | --- |
| `_components/ProjectBadges.tsx` | New `TrackBadge`/`trackOfProject` (one track chip from the staff project list). `LevelBadge` now renders the track chip only when given `projectId`, otherwise nothing; the `T1 Spark` tiers are gone. `BeaconBadge` reads "Flagship". Shared with the review pages (A1 must pass `projectId`). |
| `projects/[id]/page.tsx` | Track chip and "Track: X. Locked on submit." / "Open until submit." Removed the Robert card, Airtable card and send button, Trial badge, hours cutoff card. Flagship card, LOADOUT wording, Ore in the hours text. |
| `projects/page.tsx` | Track chip, Airtable "send missing" removed, Builder column. |
| `players/page.tsx`, `players/[id]/page.tsx` | Builders. Sync Slack photos, Last known positions, Reset position, `/pixels` link, Pixo/Airtable text removed. Ore stat from `creditFor`. Mass action and forms propose bans in days. Pending proposals, warnings and lifts show on the builder page from the shared moderation store. |
| `_components/Moderate.tsx`, `actions-people.ts` | Ban form: 1, 7, 30 days or permanent, reason required, button "Propose ban" (`proposeBan`). Warn text is LOADOUT's. Removed `banPlayer`, `resetPlayerPosition`, `syncSlackAvatars`, the Airtable actions and `updateReviewPayoutSettings`. |
| `actions-moderation.ts`, `bans/page.tsx` | Two-person rule: `confirmBanProposal` refuses the proposer (`canDecide`), the page hides Confirm and offers Withdraw for your own proposal. Proposals carry `days`. Log labels Banned, Lifted, Proposed, Warned. |
| `moderation-data.ts` | Reports lose AI fields and chat (`rule`, `subject` added); violations filed under Kindness, Own work, Safety, Privacy, Fair play, Other; chat lines removed; handles only; `proposed` list for new proposals. |
| `violations/page.tsx`, `reports/*` | Filter by rule; no AI verdict, AI analysis or chat card; "Reported item" card. |
| `notify/page.tsx`, `NotifyForm.tsx` | Builders, notifications wording, no Slack badge. |
| `reviewers/*`, `admins/page.tsx`, `TeamLog.tsx` | Handle instead of Slack ID, owner list from deployment settings, Integrity reviewers, helpers note. The payout card is "Reviewer pay": both amounts "Not set", disabled, with the fixed Stub sentence. Team log words for grants. |
| `fulfillers/[id]/page.tsx` | Builder column; "Fulfiller pay: Not set" instead of pixels earned. |

Left: `Hackatime` (LOADOUT uses it), "AI used" (a declaration), invented project names like "Pixel tile editor". Fulfilment stage names (Ordered, Credited) on the fulfiller page are A3's decision.

## A3 adjustment (content, operations and fulfilment)

One rate: `reviewer-dash/app/_generated/config.ts` now takes `oreValueUsd` (and Pixl's `pixelValueUsd` alias, kept for A1's review form) from `USD_PER_TEN_ORE / 10` in `lib/platform/review.ts`; `lib/reviewer/budget.ts` derives `ORE_PER_TEN_CENTS` from the same constant (it said 435 by hand; its comment said $4.25). Every page reads `config.economy.oreValueUsd`. `lib/eligibility/policy.ts` (untouched copy) still has Pixl's `ratePerHourUsd: 4`, used only by the flat-rate policies; the current policy uses payout history, which follows the config rate.

Shop (shop, shop-detail, forms in `_components`): `lib/shopCategories.ts` derives the categories from the item kinds in `lib/platform/shop.ts` (+ "other"); `lib/shopRegions.ts` is one fixed value, no page shows or edits it. The sample has one row per catalogue item (about 60), one Ore price, the item's tracks (or General) and a Requisition note computed from `REQUISITION_MIN_ORE` and the tracks. Removed: region tabs, the "Edit price in every region" form, the Trophies card, "Unlock via Trial", Beacon-locked, Discount %, item images and upload, the price-changing configurator and USD helper (deleted `ShopConfigEditor`, `ShopConfiguratorPanel`, `ShopItemConfigurators`, `ShopItemEditConfigurator`, `PriceUsdInput`), Pixo/Slack "save silently". A track filter replaces the region tabs. `/shop-detail` becomes "Item details": the one price and the supplier links per item (no regions). Store keys were bumped (`...V3`) so a running server reseeds.
Events: the only type is Show and Tell; no reward, bonus or shop-item fields. Community goals: the page lists the Eras with an approved-hours threshold and plain reward lines; the top-3 "RE" prizes are gone. Referrals: read-only list, `NO_REWARD_SENTENCE`, qualified (first approved ship) or waiting, no amounts, tiers, milestones or boosts. Forms and Show & Tell: words only (no DM is sent).

Fulfilment: stages are New, Claimed, Packed, Shipped, Delivered, Cancelled. Stored keys stay Pixl's (people pages read them): `ordered` and `credited` both show as Packed (no action sets `ordered` now), `done` shows as Delivered; counts, tabs and the stage bar use LOADOUT's. Actions: `markOrderPlaced` and `markOrderCredited` became `markOrderPacked` (cost and source), `sendGrant` takes a grant reference, `refreshShipsSnapshot` removed. `isOwnOrder` no longer exempts owners: nobody fulfils their own order. Removed: Funding panel and sync bar (`Funding.tsx`), HCB receipt field and links, `/fulfillment/airbridge-preview`, Slack contact button, Beacon, the fulfiller "pixels earned" column, shop imagery, the label's logo images. The list chip is "Ore: Covered / Review ..." from Pixl's pure rules over sample evidence (earned Ore at 10 per approved hour): 59 covered, 3 review required (2 flagged over budget, 1 above budget). Eligibility labels in `eligibility/format.ts` no longer name Unified, Ships or Airtable.
Operations (Blackout) and Removed: route files deleted; nav entry, route-matrix entries (`/operations`, `/removed`, `/fulfillment/airbridge-preview`) and their test lines removed. Tickets: Pixo banner, Slack wording and "Open in Slack" removed; "support requests". Budget: `BudgetView` reads `lib/reviewer/budget.ts` directly (platform $300 for 80 days, Ore owed, orders by month, Ore by track, "not decided" list, which includes the event budget as Not set); the SQL stand-in modules `lib/budget*.ts` were deleted (`opsSql.ts` stays for `pgCompat`). Settings: themes are System, Dark, Light (ThemeBridge now honours Dark and Light); Fonts section removed with Phantom Sans; the Pixo DM toggle removed; texts say the settings are kept for this server run. Stats page words and links changed (reachable only by the site's own /stats redirect rule).
Not renamed (code identifiers, never shown): `PixlTicket`, `PixlThreadMessage`, `SlackHandle`, `SlackName`, `slack_id` fields, `player_*` order fields, `/players/` route, `lib/pixo*.ts`, `lib/airtable.ts`.

## A4 adjustment (owner fulfilment of own orders)

The 22 Nov owner decision supersedes A3's earlier note that nobody may fulfil their own order. Owners may claim, pack, ship, send grants and mark their own orders delivered; other fulfillers remain refused. Cancellation and refund, flags, shipment edits, reviews and other own-record guards stay unchanged. An owner receives no fulfiller payout for their own order; payout rates and settlement for other orders remain unchanged.

## A1 adjustment (review area, layout, nav, guidelines, macros)

Words and units
- Rates come from `lib/platform/review.ts` (`ORE_PER_HOUR`, `USD_PER_TEN_ORE`, `creditFor`, and `TRACK_XP_PER_HOUR` = 10, added there). Used by `ReviewForm` (credit line), `guidelinesContent.tsx` and the desk header text. No rate is written in a copied file.
- "player" to "builder" in visible text on the review area (queue table header, audit, notes, form fields, hold and unship placeholders, past-review sections); "Slack" removed (owner card shows the handle only; the Slack profile link is gone; the first-pass checkbox no longer says "DM me on Slack"). Route names (`/players`) and data field names (`player_name`, `slack_id`) stay.
- Page titles: `export const metadata = { title }` on every tab, the desk and the Overview, so the browser title reads "X - LOADOUT Dashboard" (the layout supplies the template).
- Overview: "Everything happening across LOADOUT review.", "Players" to "Builders", the Pixels flow chart and the pixel and payout feed kinds removed.

One track per project
- `ProjectRow.track` and `research_mode` (optional, `lib/db.ts`) set from the sample ship (`lib/sample/index.ts`); `track` is in `QUEUE_FIELDS`. `ReviewTable` and the desk header show one `TrackBadge`; the tier chip, tier select ("Re-grade tier", `setProjectLevel`) and `TierAndPayout` are gone.
- `ReviewForm`: `TrackAndCredit` shows "Track: X. All Track XP from this ship goes to this track. If the work does not fit it, request changes with the reason Does not fit the track." plus the credit (Ore, dollars, Track XP). A reason chip row (`CHANGE_REASONS`, including "Does not fit the track") sets a hidden `changeReason`; the `track` chip explains that the builder may change the track. `expandMacro` takes `{ track }` so `/track` fills `{track}`.
- Notes guidance names the four quality dimensions (`QUALITY_DIMENSIONS`); Research Mode and Hardware (Lapse and the bill of materials) callouts; "Journals are due every 8 hours"; the age-flag text says 13 to 18 and leaves exceptions to an owner.
- Hardware ships show a Bill of materials card (BOM preview and download); the "Funding requested" panel, the funding chip, cart screenshots and `updateFundingAmount` are removed (`needs_funding` is false in the sample).

Removed
- Pixl economy in the form (tiers, RE, pixel payout, level ramp, Trial prize, funding deduction), bounty board, Trials (rules callout, badge, hold line), the Blackout section, badge, summary and review data (`BlackoutReviewSection`, `BlackoutBadge`, `BlackoutSummary`, `PixelFlowChart`, `FraudyAiSummary` deleted), the Blackout queue filter, the Telescreen column and button (`TelescreenReviewTable.tsx` deleted), Robert cards and the three Robert actions on the desk, the `fraud_review` desk branch, Fraudy buttons and the AI time Fraudy numbers, the HURT iframe tab, the "Pixels won" column and food-grant card on Stats, Airtable and Unified steps in the pipeline (now Submitted, First pass, Spot check, Approved), the void-payout checkboxes, Slack in the guidelines gate.
- Quiet stubs with the fixed sentence "Opens with the review service. Nothing here is saved.": AI-usage check line (final stage), AI time tab, AI draft button (disabled), Extend cutoff (disabled), macros list edit, pay, erasure, age exceptions.
- Integrity reviews: `/review/fraud-reviews` keeps the `{ review: "fraud" }` guard; tab, heading and nav label read "Integrity reviews". `lib/sample/integrity.ts` lists AI-usage and double-dip flags from the desk's sample checks; the tab says it is a stub.
- Beacon is the Flagship award (card, button "Nominate", header chip "Flagship").

Guidelines, macros
- `guidelinesContent.tsx` rewritten for LOADOUT (stages, validity checklist, time and journals, evidence, the track, hardware and Research Mode, age 13 to 18, the note and quality dimensions, status moves, recap). `GuidelinesGate` keeps Pixl's behaviour; the Hack Club link and the "heads-up in Slack" title are gone. `GUIDELINES_VERSION` stays 1 (sample data: every reviewer has acknowledged 1).
- `reviewMacros.ts`: built-ins rewritten in plain wording (triggers `/ai`, `/fraud`, `/readmeai`, `/badreadme` kept), `/track` added. `/badreadme` now ends its stem with "missing " and `hasUnfilledMacroPlaceholder` looks for "missing ." (test updated, `/track` tests added). `reviewMacros.test.ts` assertions that quoted Pixl text were edited.
- `/review/macros`, `/review/pay`, `/review/erasure`, `/review/age-exceptions` were the hand-built pages; they are rewritten with Pixl's `ui` kit and `requirePage("owner")`. The old macro editor is replaced by a built-in list (personal macros are in Settings).

Nav and top bar
- `nav.ts`: groups are Queues, Content, People, Moderation, Operations; Players link reads Builders; "Fraud reviews" reads "Integrity reviews" (`route-matrix.test.ts` updated). `TopNav.tsx`: below `lg` the primary links and the groups collapse into one "Menu"; at 390 px the page no longer scrolls sideways (scrollWidth 380). `ViewAs.tsx` is compact (32 px, label hidden under `xl`).
- Dead nav-adjacent code: none left.

Other fixes
- `doubleDip.ts`: matches "Builder disclosed" as well as "Player disclosed", and gives "another LOADOUT ship" its own banner title (sample note text changed to match).
- `actions-review.ts`: claim, heartbeat, draft, note, hold and ban timestamps use the current time (they used a clock frozen when the server started, so a claim was already expired).
- Seen, for A2 and A3: `ProjectBadges.tsx` (shared) already carries `TrackBadge`; `ReviewTable` uses `TrackBadge track`. `CommandPalette` placeholder was changed by someone to "builders". The people pages still say "player" in `lib/db.ts` field names only.

## C2 e2e suite (reviewer.spec.ts, reviewer-roles.spec.ts)
- The seven old reviewer specs (they tested the replaced UI) are replaced by `e2e/reviewer.spec.ts`, `e2e/reviewer-roles.spec.ts` and `e2e/reviewer-helpers.ts`.
- Fix: the "Sample data" line and the light/dark switch used Pixl's `--muted` (#8492a6), 3.0:1 on the light page. They now use `--secondary` (`reviewer-root.css`, `.reviewer-theme-switch` in `ThemeToggle.tsx`).
- Not fixed, skipped in the axe test with the reason in the spec: Pixl's palette fails `color-contrast` in places (white on #ec3750 at 4.0:1 on the active nav link, #8492a6 nav links on the light page at 3.0:1, info and danger badges, diff counts); the resize divider (`ReviewSplit.tsx`, Pixl's) is a focusable `role="separator"` without `aria-valuenow` (`aria-required-attr`). The `color-contrast` half is resolved and the rule is checked again (see "Desk colours").
- The sample tickets are stamped relative to the server's clock, so `sample` timestamps in `route-matrix.ts` for `/api/tickets/[ts]/*` go stale after the server has run a while; the test reads a live one from `/api/tickets`.
- The dev server answers a not-found page of the desk (a ship outside a one-queue reviewer's queue) with status 200 and empty content; the test checks the content.

## Unused files removed (25 Nov 2026)

Nothing in LOADOUT imported these, so they were deleted: `app/_ui/{Progress,Select}.tsx`, `lib/eligibility/{airbridgeCache,shipsMatch,shipsSnapshotStore}.ts`, `lib/{fraudy,operations,operationsReview,pgCompat,pixo,pixoCall,reviewGrants,robertOutcome}.ts` and `lib/sample/opsSql.ts`. Earlier sections that mention them record the port. The fraud checks LOADOUT runs live in `lib/platform/fraud/`. `copy-from-pixl.mjs` keeps the removed Pixl modules in `ADAPTED` or `RETIRED`, so a re-run does not bring them back.

## Shell v2: the owner's rail and the slim bar (6 Dec 2026)

Spec: `.ulpi/design/reviewer-shell-v2.md`. The frame of the site changed; no page, gate or action did.

| File | Change |
| --- | --- |
| `app/(reviewer)/reviewer/layout.tsx` | Skip link, one 57 px top bar that does not wrap above 760 px, the rail beside the page for owners, `<main id="main">`. `ReviewerNotice` now comes from `app/_ui/ReviewerNotice.tsx`. |
| `app/_ui/nav.ts` | One model for both frames: `layout` ("sidebar" for owners, "bar" for everyone else), `primary` and owner-only `groups` (People, Moderation, Shop and content, Programme, Review settings). New links, each with the gate its page already has (owner): Fulfillers (the Fulfillment tab), News, Operations, Review macros, Pay and perks, Erasure, Age exceptions. `activeNavHref` normalises with `publicPath()`, takes the query, and a detail page lights its list. `isShipDesk` says when a single review is open. |
| `app/_ui/TopNav.tsx` | Now only the slim bar (one to five links; folds into one Menu below 1024 or 1280 px). The More mega-menu is gone. `aria-current`, a labelled `<nav>`. |
| `app/_ui/Sidebar.tsx`, `RailState.tsx`, `rail.css` | New: the rail (wide, icons only, or a modal drawer), its remembered state (`localStorage`, in try/catch) and its styles. |
| `app/_ui/RailNav.tsx`, `RailGroup.tsx`, `RailLink.tsx`, `RailDrawer.tsx`, `railModel.ts`, `railKeys.ts`, `railFocus.ts`, `useOpenGroups.ts`, `useRailDrawer.ts`, `rail.test.ts` | `Sidebar.tsx` split into small parts with no change in markup or behaviour: the nav and its groups and links, the drawer, the pure helpers (open groups, counts, key steps, the Tab wrap) and the two hooks (remembered groups, the native dialog). `rail.test.ts` covers the pure parts. |
| `app/_ui/nav.test.ts` | Role matrix over every grant combination: non-owners see exactly the links they saw before, owners the same plus the new pages, and every link is a page the role may open. |
| `app/_ui/paletteSearch.test.ts` | The nav literal carries the new `layout` and group `id`. |

Removed (nothing imported them): `app/_components/reviewer/{ReviewerNav,ReviewerShell,CommandPalette}.tsx`, `reviewer.css`, `reviewer-layout.css`, `reviewer-theme.css`, `reviewer-fonts.ts`; `lib/reviewer/{nav,palette}.ts` and their tests; `roleGuide`, `openedBy` and `markerEffects` in `lib/reviewer/people.ts` (read by nothing but their tests, and they named pages that do not exist). The older section "Nav and top bar" above describes the bar this replaced.

## Review form v2: the single review page (6 Dec 2026)

Spec: `.ulpi/design/reviewer-form-v2.md`. The owner approved the behaviour changes below. Who may claim, review, unship or send back did not widen for any role.

| File | Change |
| --- | --- |
| `app/_components/ReviewForm.tsx` | Order is Verdict (note, change reason, hours), Audit notes, Submission details, Options. The form shows on open; nothing is claimed until the first edit (or a verdict, or a journal decision) and the claim line says "Not claimed yet" with "Leave without claiming". The send countdown after a verdict is 5 seconds, same Undo and Send now. `Esc` undoes. |
| `app/_components/ReviewVerdictBar.tsx` (new), `app/_ui/review-form.css` (new) | The pinned verdict bar: save status or countdown, credit sentence, Approve, Request changes, the one ban button, key hints. |
| `app/(reviewer)/reviewer/review/[id]/page.tsx` | "First pass" block (who, verdict, hours, deflation, note) at the top of the Review tab for final reviewers; it moved off Overview. The Actions tab ban form is gone (one line points to the verdict bar); `banProject` stays exported for the project page. Prev/Next bar: Next is "Next to review" and follows `reviewNext.ts`. The form and the unship and send back forms show by `reviewGates.ts`. |
| `app/(reviewer)/reviewer/review/[id]/ReviewShortcuts.tsx` | `N` focus the note, `T` then `R`, `A`, `O`, `N` switch the right panel (`G` is the desk-wide go-to key), `Ctrl/Cmd+Enter` Approve, `Ctrl/Cmd+Shift+Enter` Request changes. Single keys are ignored while typing. |
| `app/_ui/ShortcutsTable.tsx` | Three rows for the single review page: `N` the note, `T` then a panel letter, `Ctrl+Enter` approve. |
| `lib/reviewGates.ts` (new) | One set of gate functions for the page and the actions: `mayShowVerdictForm`, `projectActionRefusal`, `sampleClaimRefusal`, `unshipRefusal`, `sendBackRefusal`. |
| `lib/reviewGates.reference.test-helper.ts` (new), `lib/reviewGates.test.ts` | Freeze the original gates in a test-only reference and compare all role and ship flag combinations and exact refusal messages. |
| `lib/reviewNext.ts` (new), `lib/db.ts` | One rule for the next ship, used by the redirect after a verdict (`nextReviewId`) and by the Next button and key. |
| `app/actions-review.ts` | `claimForReview` (the claim, as data, with the gates of `beginReviewClaim`); `unshipProject` and `sendBackToFirstPass` enforce the page's rules (permissions audit M1); `setJournalHours` on a real ship takes the claim first when the viewer does not hold it, because the journal decision needs it; the verdict redirect uses `nextReviewHref`. |

## People and moderation pages v2 (6 Dec 2026)

Spec: `.ulpi/design/reviewer-people-v2.md`. Gates and who may do what did not change.

| File | Change |
| --- | --- |
| `lib/sample/people-live.ts`, `lib/sample/people.ts` | `getPlayer` resolves a sample builder (`u-<handle>`), else the account by Person id or handle; `listPlayers` appends accounts (300 at most). A real person's projects are the ships the desk holds. Before this, every ban, violation, report and order link for a real person was a 404. Database read errors now propagate instead of becoming a 404, an empty list or zero project counts. |
| `app/(reviewer)/reviewer/players/**` | A real account shows its name and email read only and no erase form; a "Sample" badge marks fixtures when both kinds are listed. `updatePlayerInfo` and `deletePlayerAccount` refuse a real account in the action too. |
| `lib/teamNote.ts`, `app/_components/TeamDataNote.tsx`, `app/_ui/dataScope.ts` | One sample notice beside the team edit controls (Team and roles, Reviewers, a reviewer's page). The layout's generic notice is switched off on those pages so there is one. Tickets and Fulfillment cards still need it from their own files. |
| `admins/page.tsx`, `reviewers/page.tsx` | Team log on Team and roles only (Reviewers links to it); the disabled Reviewer pay card is now a link to `/review/pay`; role labels aligned ("Edits submissions", "Final reviewer"); the Fulfillers card has its one-line description. |
| `superadmin/page.tsx`, `superadmin/actions.ts` | `requirePage("reviewer")` after the secret check, as the route matrix says. Same people may use it (owner or admin marker). |
| `players/[id]/impersonate.ts` | Comment only: the action is wider than its owner-only page on purpose (audit M2). |

## Reviewer operations v2 (6 Dec 2026)

- Tickets reloads through the existing reviewer gate when the list request loses access. The helper and fulfiller cards use the team roster notice.
- Fulfillment's order rows and region come from the database. Stage counts, shop totals, Ore checks, contact details, label previews and the fulfiller leaderboard and history use fixtures and carry local sample labels. Label printouts identify themselves as samples. The fulfiller history uses the queue's stage names.
- The Notify page supports composing and previewing with sending disabled. The per-builder Notify action now returns a stub error and never reports delivery. Ideas changes affect the sample list. Community Goals shows the participant Era preview alongside the sample Era settings. Builder form decisions are saved with their notes, and development sample decisions reset at restart.
- Operations and News explain the next action when the list is empty. The Operations and News pages use database records.

## Reviewer queues v2 (6 Dec 2026)

- Needs review uses one queue toolbar with queue counts, project type, ship search, wait sort, and live status. Review tables show integrity badges only to viewers with the integrity grant.
- Second pass uses its original final-review gate and adds an owner-only Ban proposals view. The old Proposed bans route checks the owner gate before redirecting.
- Review history brings the Reviewer log and Audit notes together behind their owner gate. The original addresses select the matching view. Verdict rows retain their details in one disclosure.
- The Review history page keeps its selection, filtering and formatting in `history/history-view.ts` (unit tested in `history-view.test.ts`), with the toolbar in `HistoryFilters.tsx` and the table, rows and disclosure in `HistoryTable.tsx`. The page checks access first, then reads the audit batch. Query handling, rows and markup are unchanged.
- The queue pager keeps the selected filters and shows a range and page size. Reviewed and Second pass respect the viewer's queue scope, as does the pending endpoint.
- Integrity-only reviewers can read flagged ship titles. Ship links require the reviewer role. Macros, Pay and perks, Age exceptions, and Erasure share a Review settings header and keep their owner gates.

## Review tabs (24 Dec 2026)

Replaces the merged tabs of "Reviewer queues v2" and the hand-set "Integrity reviews" label.

- The tabs are Needs review, Reviewed, Stats, Ending score, Fraud reviews, Proposed bans (owner, counted), Spot check (owner or final reviewer, counted), Reviewer log (owner), Audit notes (owner) and Guidelines.
- Spot check and Proposed bans share `FinalQueue.tsx`. Reviewer log lists every verdict with its checks in the row. Audit notes has the reviewer, sort and order pickers. Selection and formatting live in `audit-view.ts`. The History verdict filter is gone.
- `/review/second-pass` and `/review/history` are redirected by the proxy, by their `view`.

## Reviewer action audit (10 Dec 2026)

- `app/actions-review.ts`: dismissing the macro setup prompt now persists its dismissed flag; the unavailable hours cutoff redirects with an error notice that nothing changed; the unused Robert and food-grant exports were removed.
- `app/actions-moderation.ts`: the per-builder notification action redirects with an explicit notice that nothing was sent; it no longer returns a sent count without a delivery service.
- `app/_components/NotifyForm.tsx`: a failed builder search shows "Builder search is unavailable" instead of "No builders found."; a reply to a query the user has since changed is dropped.
- `lib/sample/people-live.ts`: account and project read failures propagate instead of becoming a missing account, an empty list or zero project counts. With no database configured the sample builders are unchanged.
- `app/(reviewer)/reviewer/operations/page.tsx`: the schedule reads 25 rows per page from the URL and reports the full count. An unknown operation address falls back to the operation in progress, as before. The audit history stays at its newest 12 rows.
- `app/_ui/admin.css`, `app/reviewer-root.css`, `app/_ui/rail.css`, `app/_ui/review-form.css`, `app/_ui/ViewAs.tsx`: reviewer text sizes follow the shared reading-size setting (`--reading-scale`), so 200% doubles them and 100% is unchanged; top-bar links, buttons and selects are at least 44px high. The colour change made with this pass reached its contrast figures by darkening the colours themselves (the dark primary went from `#ec3750` to `#bc445a`, the orange preset to a brown `#9a613a`), left the light-theme green button at 3.09:1 and light-theme cyan words at 4.0:1, and gave light muted, secondary and placeholder words nearly one colour. It is replaced by "Desk colours" below.
- `lib/eligibility/ships.ts`: removed the invented sample provider, refresh, cooldown and URL-normalisation code, which nothing used; the type shapes `evidence.ts` imports stay.

## Desk colours (10 Dec 2026)

Brief: `.ulpi/design/reviewer-desk-contrast.md`.

- A tone has two values in `app/_ui/admin.css`. `--hc-<tone>` is the colour as drawn (fills, borders, dots, meters, charts, tints): Hack Club red `#ec3750` and purple `#a633d6` in both themes, and the other tones as Pixl has them. `--hc-<tone>-ink` is for words in that tone.
- Words on a solid accent are dark ink (`--on-primary`), 4.65 to 5.82:1 on the red, orange, green, cyan and blue presets. Purple keeps white (5.16:1; dark ink would be 3.62:1) and darkens on hover instead of brightening. So the buttons and counts that had white words on red now have dark words.
- The red, orange, green, cyan, blue and purple presets are the colours the desk had before: `#ec3750`, `#e8590c`, `#12a37b`, `#1f8fb3`, `#338eda`, `#a633d6`.
- Words in a tone are often not the drawn colour. On dark, red, blue and purple are lightened. On light, red, orange, yellow, green, cyan and blue are darkened (as drawn they are 1.5 to 3.5:1 on these surfaces) and purple slightly; orange, yellow and green words stay olive or brown on light, and no accessible value keeps them bright.
- A badge's word is its tone mixed with the text colour, 70% tone on dark and 40% on light (`app/reviewer-root.css`). The lowest measured is 4.59:1 (purple on a hovered row on dark, yellow on a sunken row on light).
- Text steps, lowest ratio over the four surfaces: dark 15.3 text, 8.8 secondary, 5.3 muted, and placeholder 4.84 on the input; light 12.4, 8.2, 5.7, and placeholder 4.54 on the input.
- `e2e/reviewer.spec.ts` no longer skips axe's `color-contrast` rule.
- Not checked: the editor themes in `app/_ui/themes.css`, which the settings page does not offer.

## UI audit sweep (9 Dec 2026)

Brief: `.ulpi/design/platform-shell.md` (the audit checklist from the former ui-audit-sweep brief, now merged there). This sweep left Pixl's `app/_ui/admin.css` untouched and put its overrides in `app/reviewer-root.css`; the badge shares and the green button's ink are superseded by "Desk colours" below.

| File | Change | Why |
| --- | --- | --- |
| `app/reviewer-root.css` | Badge words mix their tone with the text colour (80% tone on dark, 45% on light). | Tone on its own 14% wash was 1.5 to 3.3:1 on the light page. |
| `app/reviewer-root.css` | Dark ink on the green button fill. | White on green was 1.9:1. |
| `app/reviewer-root.css` | The top bar is opaque. | The built CSS kept no standard `backdrop-filter`, so page text showed through the bar. |
| `app/reviewer-root.css` | Segmented controls wrap as a flex row under 640px; card headers wrap; the data info panel and the Fulfillment filter panel stay on screen. | The chart range stacked into four rows and controls were cut off at 320px. |
| `app/_ui/ViewAs.tsx`, `app/_ui/rail.css`, `app/(reviewer)/reviewer/layout.tsx` | The development-only account switcher moved beside the search; sizes moved from inline style to CSS. | It was pushed off the left edge of a phone screen. |
| `app/(reviewer)/reviewer/forms/FormEditor.tsx`, `community-goals/page.tsx` | Question rows and Era actions wrap. | The question text field shrank to about 20px and Remove and Delete were cut off at 320px. |
| `app/(reviewer)/reviewer/review/[id]/page.tsx` | The previous and next bar wraps. | "Next to review" was cut off at 320px. |

## Black and white staff area (14 Dec 2026)

Brief: `.ulpi/design/staff-monochrome.md`. `app/_ui/admin.css`, `app/_ui/tokens.css` (new), `app/reviewer-root.css`, `app/_ui/rail.css` and `app/_ui/review-form.css` no longer track Pixl: the staff area is strict black and white, and `copy-from-pixl.mjs` no longer copies `admin.css` or `themes.css`. `themes.css` (the editor themes) is deleted, and so are the accent picker and the `data-accent` rules. The class names (`hc-*`, `rv-*`, `rf-*`) and token names are unchanged, so the components and pages still work.

## Orchard UI layout in LOADOUT's colours (20 Dec 2026)

Brief: `.ulpi/design/reviewer-orchard-layout.md`. The black and white look is replaced: `app/_ui/tokens.css` now holds LOADOUT's palette (graphite and plate in the dark, beige and cream in the light, blue or rust as the accent, the Field Zine status colours, chart colours that were never defined before), and `admin.css`, `rail.css` and the page stylesheets lay the pages out the way Orchard UI does (a floating sidebar sheet, the page frame and head, ringed sheets instead of bordered boxes, inset table rules, capsule tabs, status pills). `scripts/staff-mono.mjs` became `scripts/staff-palette.mjs`. Class names, token names, review logic and data are unchanged.

## Pixl-style journals (20 Dec 2026)

Brief: `.ulpi/design/pixl-style-journals.md`. Owner decision: journals are secondary and work as Pixl's do.

- Real ships: the verdict form's "Hours to credit" is now read (it was ignored). It is one total for the ship, at most the claim, and the claim is the time approved before plus this cycle's entries, an untouched entry in full and a cut one at what the reviewer kept (`lib/platform/review-actions.ts` `creditedMinutesOf`, `lib/platform/review-rules.ts` `creditedTotal`). A per-entry decision in the Journals tab is only needed to lower one entry; the verdict no longer asks every entry for a decision. On the final approval every entry of the cycle becomes approved.
- Sample ships already followed Pixl here (the form's hours and `store.journalApprovals`), so their path is unchanged.
- Words: the "Journals are due every 8 hours" lines in `ReviewForm.tsx` and `guidelinesContent.tsx` now say journals are optional and an untouched entry counts in full. `JOURNAL_HOURS` and `journalsExpected` were removed from `lib/platform/review.ts`.

## Staff MCP (21 Dec 2026)

Brief: `.ulpi/design/reviewer-mcp.md`. Owner decision: port Pixl's staff MCP server (`lib/mcp/`, `app/api/mcp/route.ts`, `app/mcp/`, migration `0249_mcp_tokens.sql`) as it is, changing only what LOADOUT's roles and data need. The rules and the tool list are in `reviewer-dash/lib/mcp/README.md`. The copy script does not copy these files; they are hand-ported and listed in `ADJUSTED.txt`.

| File | Change from Pixl | Why |
| --- | --- | --- |
| `lib/mcp/tokens.ts`, `tokens.test.ts` | Prefix `ldm_`; a token belongs to a Person id. | LOADOUT's people are Person rows, not Slack ids; `ldk_` is the builder API key. |
| `lib/mcp/confirm.ts`, `confirm.test.ts` | The binding names the actor and builder Person ids; the key is `LOADOUT_MCP_CONFIRM_SECRET`. | LOADOUT has no session-signing secret (sessions are random tokens in the database). |
| `lib/mcp/auth.ts`, `auth.test.ts` | `accessFor` takes the Person id. | Same reason. |
| `lib/mcp/tokenStore.ts` | Prisma and a serializable transaction where Pixl uses SQL and an advisory lock. | LOADOUT's data access is Prisma. |
| `lib/mcp/safe.ts`, `safe.test.ts` | Only the text and number guards, plus `safeHttp`. | Pixl's SQL readers are replaced by `sources.ts`. |
| `lib/mcp/sources.ts` (new) | The data behind the tools: the functions the reviewer pages call, and `accessForPerson`. | A tool answers from what the dashboard shows, sample rows in development included, and says so. |
| `lib/mcp/tools.ts`, `tools.test.ts`, `e2e.test.ts` | Tools read `McpSources` instead of running SQL; `pixl_*` became `loadout_*`; `ban_player` became `ban_propose` (a different owner confirms on Bans, as the dashboard's own rule); review tools need the guidelines acknowledged; `loadout_stats` is owner-only like the Overview; `tools-more.ts` holds the rest of Pixl's tools on Prisma (all but `ban_player` and `bounty_claims`). Applied confirm tokens are rows of `McpConfirmUse` (Pixl stamps them into `mod_actions`). | LOADOUT's moderation rule, its pages' role gates, and its schema. |
| `app/api/mcp/route.ts` | Answers on the review host only; audits with the Person id. | Every reviewer API answers only there (`lib/reviewer/host.ts`). |
| `lib/mcp/clients.ts`, `clients.test.ts` (new) | Setup text for Claude Code, Codex, T3 Code, OpenCode, Gemini CLI, Cursor and other clients, in a "Connect an app" card on the page. | Pixl shows the Claude Code command only; staff here use other clients too. |
| `app/(reviewer)/reviewer/mcp/` | Pixl's page, actions and client component; owners see other people's tokens by display name; no-database notice. | Person ids are opaque to read. |
| `prisma/schema.prisma`, migration `20261221120000_reviewer_mcp_tokens` | `McpToken` and `McpConfirmUse`. | Pixl's `mcp_tokens` table, in Prisma's naming. |

Other files changed outside the copy: `app/_ui/nav.ts` (owner Account group), `app/_ui/dataScope.ts` (`/mcp` notice), the Settings page (one line to MCP access), `lib/reviewer/route-matrix.ts` and its test (`/mcp` page, `/api/mcp` as a token route), `lib/platform/public-routes.ts` (`/api/mcp` is a bearer-key route), `lib/platform/privacy-data.ts` and `privacy-erasure.ts` (an erasure request revokes MCP tokens, completion deletes them), and `docs/development/erasure-inventory.md`.

Packages added to `apps/landing`: `@modelcontextprotocol/server` (Apache-2.0) and `zod` (MIT), the two Pixl's MCP uses.

## Review logic that fits LOADOUT (20 Dec 2026)

Sample ships now follow the same rules as real ones, and the desk stops offering what a real ship refuses.

| File | Change | Why |
| --- | --- | --- |
| `app/actions-review.ts` `reviewProject` | A sample ship on hold takes no verdict; only an owner confirms a ban at the final pass (`canConfirmBan`); an approval needs hours to credit; an update ship needs 5 new approved hours (`updateMinimumMet`); approving a ban proposal overturns it and leaves the ship in the second pass (audit `ban_overturned`). | Pixl's sample path let any final reviewer ban, gave verdicts on held ships and had no update minimum, so the sample desk taught different rules from the real one. |
| `app/actions-review.ts` `holdReview`, `releaseReviewHold` | A hold needs a reason, a collaborator can't hold, another reviewer's hold is replaced only by an owner, and only the reviewer who held it or an owner releases it (`placeHold`, `canReleaseHold`). | The same rules `lib/platform/review-actions.ts` applies to real ships. |
| `app/actions-review.ts` | `setProjectLevel` (tier 1 to 4) and `updateFundingAmount` are removed. | Their controls were already gone; LOADOUT has no tiers or funding requests. |
| `app/(reviewer)/reviewer/review/[id]/page.tsx`, `projects/[id]/page.tsx` | Real ships no longer show the Flagship card, the second-pass checklist or the submission edit form, which all refused with "This isn't available for a real ship yet." Sample ships keep them. | Flagships are planned and not built (`plans/ROADMAP.md`); the checklist is Pixl's; a real ship's name, links and description stay the builder's. |
| `app/(reviewer)/reviewer/review/[id]/page.tsx` | The triage line and the Triage note card are gone, and the hours caption says that an untouched entry counts in full. | The human fraud triage is retired (`review-decisions.ts`), and the old caption asked for a decision on every entry. |
| `ReviewDetailTabs.tsx`, `projects/[id]/page.tsx`, `history-view.ts` | A "Ban overturned" label for the new audit verdict. | The history showed the raw value. |
| `lib/platform/review-decisions.ts` `maySendBack`, `lib/platform/review-actions.ts` `sendBackShip`, `app/actions-review.ts` `sendBackToFirstPass`, `lib/reviewGates.ts` | A real ship in the second pass can be sent back to the first pass by an owner or a final reviewer, with a reason: it returns to the queue (`submitted`), the first-pass recommendation and the claim clear, the pending Ore is released, and the audit row (`review.sendback`, verdict `sent_back`) shows in the history as "Sent back to first pass". A held ship and a ban proposal are not sent back, on real and sample ships alike. Sample send backs are recorded in the history too. | Owner decision (20 Dec 2026). It was refused on real ships, so a final reviewer could not undo a weak first pass. |

## Re-ship clarity and dead controls (21 Dec 2026)

Brief: `.ulpi/design/reviewer-reship-clarity.md`. Owner decision: a re-shipped ship should not pile up flags as Pixl's does, and the AI draft goes entirely.

- The AI draft is gone: the panel in `ReviewForm.tsx`, `generateAiReviewDraftAction`, `lib/aiReview.ts`, `lib/platform/integrations/external-ai.ts`, the `ai_draft` grant (`lib/reviewer/access.ts`, `lib/roles.ts`), `canAiDraft` and the toggle on a reviewer's page. An old `ai_draft` grant now gives nothing; `TeamLog.tsx` keeps its label so older log rows still read.
- The "Extend hours cutoff" form, its action and the "AI-usage check" lines are gone: none of them saved anything.
- One technical-features minimum: 20 characters (`lib/auditNote.ts`, as Pixl's). The unused 120 in `lib/platform/review.ts` is removed.
- An update ship shows one "Update ship" card instead of the Update badge, the cumulative-hours warning and the change note. `ShipBadges` takes `showUpdate`.
- The Journals tab folds entries approved on an earlier ship (`JournalRow.earlier_ship`, set in `lib/real.ts journalRow`) under "Approved on earlier ships": read only, no hours form.
- The automated checks show only this ship's results (`lib/platform/fraud/checks.ts splitByShip`, `shipChecksForSeq`), with the last ship's under "From earlier ships".

## Evidence from GitHub, re-run and flags (21 Dec 2026)

Brief: `.ulpi/design/reviewer-evidence.md`. Owner decision, 21 Dec 2026.

- `lib/commits.ts`: a real ship on GitHub reads its commits (paged), one commit's diff and its README from GitHub (Pixl's `fetchGithub`, `ghFetch` and `fetchCommitDiff`, MIT). Commits carry `coAuthors` from Co-authored-by lines; `forgetRepo` clears what was read. `CommitList.tsx` shows the co-authors. The commits API route reads the page it is asked for.
- `lib/real.ts`: `used_ai` and `ai_notes` come from the builder's AI declaration.
- `app/actions-review.ts` `rerunShipEvidence` and `lib/platform/review-actions.ts` `rerunEvidence` (rule `mayRerunEvidence`): Hackatime for the team, the double-dip check and the pre-check (`precheckOne`) again, once every 10 minutes per ship, audited as `review.rerun`.
- `lib/platform/fraud/evidence-flags.ts` (rules) and `evidence-flags-data.ts` (reads): copied journal text, very long coding days, journal hours above tracked time and journal time with no tracked coding. `dismissShipFlag` / `dismissEvidenceFlag` keep a reason in `EvidenceFlagDismissal` (migration `20261221090000_evidence_flag_dismissals`), audited as `review.flag_dismiss`. `FraudChecksPanel.tsx` lists them above the checks.

## Per-person hours and review fields (21 Dec 2026)

Brief: `.ulpi/design/reviewer-fields-deflation.md`. Owner decision, 21 Dec 2026.

- Per-person deflation: on a real team ship, `ReviewForm.tsx` shows one hours box per person with entries this cycle (`personHours:<person id>`). `lib/platform/review-actions.ts` `personCaps` reads them on an approval, `team-credit.ts capAuthorMinutes` spreads a cut over that person's entries in whole minutes, the entries are saved as reviewer decisions and the audit row keeps `personMinutes`. Any cut asks for the deflation reason, on the form and on the server.
- Review fields (an idea from Ari's custom review fields, no code): owners add tick box, text, number or choice questions on Review settings, Review fields (`app/(reviewer)/reviewer/review/fields`), optionally for some tracks only and optionally required to approve. Rules in `lib/platform/review-fields.ts`, storage in `review-fields-data.ts` (`ReviewField`, migration `20261221125000_review_fields`), every change audited as `review_field.*`. Real ships ask them on the review form; the verdict keeps the answers with their labels as `fieldAnswers`, and the Reviews tab shows them under "Review questions". Sample ships do not ask them.

## Saved settings, the real shop and two money rules (21 Dec 2026)

Brief: `.ulpi/design/reviewer-staff-shop.md`. Owner decision, 21 Dec 2026.

- Staff settings (theme, macros, panel width, review defaults) are saved per person in `StaffSetting` (migration `20261221140000_staff_settings`), read through `parseStaffSettings`. They were kept in memory and refused in production. Erasure removes the row and the export includes it. Only a preview with no database still keeps them in memory.
- With a database, Shop edits the real catalogue (one searchable list; `/shop-detail` redirects to it, brief `.ulpi/design/shop-admin-cleanup.md`; `lib/platform/shop-admin-data.ts`): show or hide an item, set its units left, set its price and price links, each audited as `shop.item.*`. A price set by hand (`ShopItem.priceSetAt`, migration `20261221150000_shop_item_staff_price`) is kept by the shop seed and not posted as a change. The sample catalogue editor stays for a preview with no database.
- An owner who holds an order's claim or raised its over-budget flag cannot approve that flag (`clearOrderFlag`, `nextStep`): another owner does.
- Custom Orders are quoted, sent back for changes or declined by owners only, and never by the person who asked for one.

## Hubs with tabs in the owner rail (21 Dec 2026)

Brief: `.ulpi/design/reviewer-hub-tabs.md`. Owner decision, 21 Dec 2026: the owner rail was cluttered, mostly by fulfilment pages.

- `nav.ts`: a rail link can be a hub with `tabs`. Fulfilment (Orders, Shop, Item details, Fulfillers), Moderation (Reports, Violations, Bans) and Community (Events, Show & Tell, Community goals, Ideas, Forms, News, Referrals) are one link each, and Review settings is one link over its own tab strip. The owner rail went from 33 links to 14, plus MCP access in the Account group added with the MCP server. `railItems` is what the rail shows; `navItems` still lists every page for search, the g shortcuts and the tests, and `activeNavHref` lights the hub for any of its tabs.
- `HubTabs.tsx` (in the layout) draws the hub's tabs above the page, marking the current one. A fulfiller sees the desk alone, so no strip.
- The Fulfillers button on the desk, the Custom Orders button on the review queue and the Shop and Item details buttons on the real shop pages are gone: the tabs and the desk's type filter replace them.
- Budget shows one sample-data note, in its page head, instead of three.

## Discounts and the money math (21 Dec 2026)

Owner decision, 21 Dec 2026: a builder's discount lowers what they pay in Ore, not what the items cost the team, so Ore paid at the plain rate undercounts real cost.

- Each order line now keeps its price before discounts (`ShopOrderLine.baseUnitOre`, migration `20261221160000_order_line_base_price`). Older lines fall back to the item's current base price.
- The fulfiller buy budget is the items' price before discounts at the shop rate (`budgetOreOf`, never less than what was paid), on the desk, in the order detail and in the pack check. A Custom Order's budget is its quote's price before discount. A discounted order no longer reads as over budget when it is bought at the normal price.
- Budget reads the live database on every load (`lib/platform/budget-data.ts`, `liveBudgetData`), and the sample only in a preview with no database. Production with no database says it is not available, never the sample. Balances are each builder's confirmed and pending Ore. Nobody can know which track Ore will be spent in, so each balance is priced at most at that builder's biggest discount today (`bestDiscountPercent`: best track's level discount, plus a Field Requisition they still hold there, capped at 40%), and an expected figure applies the discount builders actually got on past orders (`discountRatio`). Open orders (placed shop orders and accepted Custom Orders, whose buying is not recorded yet) are priced before discounts. Orders by month shows Ore paid beside the items' cost before discounts. `creditedTrackMinutesForAll` reads every person's credited hours in one query, by the same rule as `creditedProjects`; a database test checks they agree.

## Page moves (21 Dec 2026)

Owner decision, 21 Dec 2026: small layout moves, so each thing has one home.

- Ideas moved from the Community hub to the Moderation hub (`nav.ts`): ideas are moderated (removed and restored), so Moderation's tabs are Reports, Violations, Bans, Ideas.
- Team & roles is the one page that adds or removes staff. The Helpers card at the bottom of Tickets, the Add a reviewer form on Reviewers and the add and remove controls on Fulfillers are gone; Reviewers points to Team & roles, and Fulfillers is a read-only roster (what each fulfiller holds and has shipped) with a link to Team & roles. Team & roles already added and removed helpers, reviewers and fulfillers; its fulfiller removal now keeps the roster's rule that someone holding open orders can't be removed (`removeFulfillerAction`, `canRemoveFulfiller`). The roster's own actions (`addRosterFulfiller`, `removeRosterFulfiller`) and `findRosterPerson` had no caller left and were deleted. Removing a reviewer still needs a reason and stays on the reviewer's own page, opened with Manage on Team & roles.
- A reviewer lands on Review: the Overview sends every non-owner to their landing page (`landingFor`, a reviewer's is `/review`), and "My stats" left the reviewer's bar, because it was the same page as Review's Stats tab.
- The pages that only redirected (`/review/hardware`, `/review/log`, `/review/audit`, `/review/proposed-bans` and the old owner `/stats`, which the proxy already sent to `/review/stats`) are deleted. The proxy redirects them instead (`movedTo` and `movedUrl` in `lib/reviewer/host.ts`), keeping the visitor's filters and adding the view they pointed at, so old links still land. The pages they land on still check the role. Code only those pages used went too: `legacyHistoryHref`, `loadStats`, the sample `publicStats` and `publicGallery`, and the database readers `readPublicTotals`, `readShipsSeries` and `readApprovedGallery`, with their tests.
- Hub tabs sit under the page head everywhere, as Review's and Review settings' tabs already did. The layout hands the nav down (`HubNavProvider`) and `PageHeader` draws the strip after the head; the fulfilment desk's own heads place `HubTabs` the same way. Back links straight under a tab strip are gone ("All reports", "← All orders" on Fulfillers, and "← All orders" on an order for owners, who have the Orders tab). A fulfiller has no tab strip, so the order page keeps its back link for them. The Ideas page keeps its head when it is not available, so the Moderation tabs still show.

## Shop-wide sale (22 Dec 2026)

Owner decision, 22 Dec 2026: alongside each builder's own discount, the shop sometimes runs a sale for everyone. Pixl puts a sale on single items (a percent and an end time); LOADOUT has one sale for the whole shop, built from that idea only.

- An owner starts, changes or ends it on Shop (`SaleCard` in `RealShop.tsx`, actions `setSale` and `endSale`): a whole percent from 1 to 40 and an optional end, entered and shown in UTC. With no end it runs until an owner ends it. Every change is audited (`shop.sale.set`, `shop.sale.ended`). It is one row, `ShopSale` (migration `20261222120000_shop_sale`); the rules are in `lib/platform/shop-sale.ts` and the reads and writes in `shop-sale-data.ts`.
- The sale adds to the builder's own discount: `priceFor(item, approved, salePercent)` puts it on top of the level discount, General items included, and a Field Requisition adds its 10% on top of both. The whole is still capped at 40% (`DISCOUNT_CAP_PERCENT`), so a builder already at the cap gets nothing more. `ShopPrice.sale` is the part the sale actually gave.
- `getEarnedShopProgress` reads the running sale, so the shop grid, Within reach, the afford filter, the item page (a "Shop-wide sale" row), the wishlist and checkout all use the same percent. Checkout reads it inside its own transaction. Orders already placed keep the price they paid. A Custom Order quote takes the sale running when it is issued and keeps it, as it keeps the level discount.
- The builder shop shows a banner while a sale runs, with its end.
- Budget prices each balance at the builder's biggest discount today with the sale on top (`bestDiscountPercent(approved, available, salePercent)`), still capped at 40%, and the balances line names the sale. `BudgetData.salePercent` is the sale running when the page loaded.

## Erasure notice on held and disputed ships (25 Dec 2026)

Erasure is not delayed for a hold or a ban proposal, so the desk says when it is about to happen. `ErasureNotice.tsx` (LOADOUT) holds the callout and the row data; `ReviewTable` takes an `erasure` map and shows one badge in the Status cell; the Needs review, Spot check, Proposed bans and ship review pages pass it in. Brief: `.ulpi/design/reviewer-erasure-notice.md`.
## Desk fixes (25 Dec 2026)

Owner decision: journal edits, the public journal link and the project actions behave as Pixl's do. No NPS page.

- A builder's edit of a journal entry sets `JournalEntry.editedAt` (only `updateJournalEntry` does). The review page, the desk project page and the public journal show "edited <date>"; the builder sees "(edited)".
- Checks (repo, demo, review time) are printed only for real verdicts. A first pass says hours were recommended, not credited.
- The public journal link is made at final approval. Only owners and final reviewers see it. An owner can still make one for an approved project that has none; replace and revoke stay with owners.
- The pending-queue poll writes no audit row when allowed (refusals still do) and pauses while the tab is hidden.
- Archive, unarchive, reject, restore and send back to review work on real ships (`lib/platform/desk-extras.ts`, `review-actions.ts`). Owners only, never on their own or a team project, with a reason and an audit row. Rejected is a flag beside the status. Send back takes back the Ore the ship earned (the same code as Unship) and puts it at the front of the first-pass queue.
- Spot check counts claimed ships, as its list does. A decided ban proposal returns to Proposed bans when no ship follows. `/second-pass?view=bans` opens Proposed bans. Desk text says Spot check.

## Hackatime tab: stats and charts (26 Dec 2026)

Brief: `.ulpi/design/reviewer-hackatime-tab.md`. Matches Pixl's `HackatimePanel`, `FileTimeCard` and trust card, on LOADOUT's stored daily rows.

- `HackatimePanel.tsx`: tiles (tracked time, coding sessions, days coded, longest day), `HackatimeDays.tsx` (time by day or week, flagged days striped, a table of every value) and a bar per linked Hackatime project. Project and builder pages use the same panel without the live parts.
- `HackatimeDetail.tsx` (`HackatimePerson`): coding sessions through `loadSessions` (`lib/platform/hackatime/review-evidence.ts`), counted from the spans commits already use; trust factor, `HackatimeBreakdown.tsx` donut and time by file stay behind `LOADOUT_HACKATIME_REVIEW_DETAIL`. Read once, when the tab is first opened.
- Not taken from Pixl: "% of all-time" per project, because it would show how much a builder codes elsewhere.
- `ChartFills.tsx`: the budget page's pattern fills, now shared. Sample ships fill the charts from their own journal days, languages and trust.

## Hand edits the copy script would have undone (25 Dec 2026)

These copied files had been edited here but were not in `ADJUSTED.txt`, so a re-run of the copy script would have put Pixl's version back. They are listed now:

- `DoubleDipBanner.tsx`, `doubleDip.test.ts`: LOADOUT wording for the double-dip notice.
- `OptionsEditor.tsx`: accessible names on its controls.
- `bklitTheme.ts`, `components/charts/grid-lines.tsx`: chart colours come from the desk tokens.
- `lib/endingScore.ts`: the scoring window comes from LOADOUT's environment variables.

## Ideas removed (owner decision, 28 Dec 2026)

- The Ideas board is gone, and with it the staff Ideas page, its Moderation tab, its actions and its sample posts. A migration drops the three tables and the
  old idea notifications.
