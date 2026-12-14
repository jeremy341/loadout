# LOADOUT design briefs index

[`DESIGN.md`](DESIGN.md) is the tool-compatible entrypoint and links to the canonical [design system](../../docs/design/system/design-system.md), which is the only current source for tokens, type, colour, grain, rulers, icons and motion. The records below hold what was decided and built. A record does not authorize a change, and where a record disagrees with the design system, the design system wins.

Updated 13 Dec 2026 in the docs cleanup. Finished one-off briefs, superseded briefs and the v1 reviewer briefs were removed; git history keeps them. Every brief still in this folder is listed once below. A brief that shipped code or a test still cites is kept.

Status words come from each brief's own header. Most participant and reviewer briefs say "not reviewed by the owner yet".

## Owner decisions that the briefs must match

- Levels run to LV.20 at about 275 approved hours in one track. The level discount reaches 20% at LV.20, with a 40% combined cap.
- Ore: 10 Ore = $4.35 internally. Visitors see Ore only.
- Each project has one track. Research Mode is a modifier, not a fifth track.
- Ages 13 to 18.
- No forum, threads or chat on Community.
- Platform body text is 15px. Docs and the homepage keep 16px.

## Public site, brand and accessibility

Merged records (the 25 Oct merge; each section keeps its original text):

| Record | Covers | Briefs |
|---|---|---|
| [`accessibility-record.md`](accessibility-record.md) | Accessibility standard, remediation, field panel, display preferences, colour-vision palettes, Docs colour follow-up | 9 |
| [`homepage-copy-record.md`](homepage-copy-record.md) | Homepage voice and copy, depth-navigation copy, Community Era overview, who is behind LOADOUT, IRL concept card, organizer copy | 8 |
| [`homepage-layout-motion-record.md`](homepage-layout-motion-record.md) | Homepage layout and motion. Part of it is proposed and not built; check each section | 9 |
| [`mole-record.md`](mole-record.md) | Orry the mole: look, behaviour, moods and sequences | 2 |
| [`prize-record.md`](prize-record.md) | Prize belt, loop spacing, prize photos | 3 |
| [`brand-and-type-record.md`](brand-and-type-record.md) | Logo and helmet mark, share preview, custom cursor, open C in the pixel font, pixel icons, the Ore currency | 6 |
| [`site-navigation-record.md`](site-navigation-record.md) | Compact mobile nav, Docs guides drawer, 404 and cave-in pages, Era footer, FAQ readability, community links | 6 |

Separate public-site files:

- [`mole-timer-lifecycle.md`](mole-timer-lifecycle.md): internal lifecycle contract for the homepage mascot's one-shot timers.
- [`prize-numbers.md`](prize-numbers.md): the prize and Ore number readouts. Its status line is from October and has not been refreshed.
- [`irl-ticket-prize.md`](irl-ticket-prize.md): the Düsseldorf IRL ticket as one limited item in the shop belt, not open for registration. Its status line is from October and has not been refreshed.
- [`review-queue.md`](review-queue.md): the public Review Queue and participant navigation, with the 19 Nov 2026 audit pass.
- [`review-queue-paper-pipeline.md`](review-queue-paper-pipeline.md): the Review Queue pipeline summary on the paper sheets (3 Dec 2026).
- [`ui-audit-sweep.md`](ui-audit-sweep.md): the 9 Dec 2026 repair pass across the site, with the defect checklist the audits use.
- [`ui-leftovers.md`](ui-leftovers.md): 10 Dec 2026, five participant defects closed at their cause (pixel face f ligatures, approved hours, Settings API tab at 320px, Expeditions search hint, order Items table at reading size 200).
- [`mine-marker-pass.md`](mine-marker-pass.md): 13 Dec 2026, the Marker pass entrance (one depth-marker band sweeps down once per tab session on the homepage), the Konami and logo-tap shift stamp, the console greeting and the 404 lines for character names. Not reviewed by the owner.
- [`not-found-paper-v2.md`](not-found-paper-v2.md): the participant 404 as a paper map of the real sections (5 Dec 2026).
- [`docs-sidebar-paper.md`](docs-sidebar-paper.md): the Docs sidebar and type on the paper stock (5 Dec 2026). Docs keep 16px body text.
- [`motion-paper-effects.md`](motion-paper-effects.md): paper stamp and journal tape.
- [`homepage-loadout-fit.md`](homepage-loadout-fit.md): 12 Dec 2026, the homepage after the LOADOUT feel work: one filled button on the first screen, a 12px label floor, 44px nav controls, Toolbelt values labelled as working numbers. Not reviewed by the owner.
- [`homepage-less-vibed.md`](homepage-less-vibed.md): 12 Dec 2026, a small pass on critiques that the homepage reads as generated. It keeps the list of owner items that were not built. Not reviewed by the owner.
- [`homepage-sheet-levels.md`](homepage-sheet-levels.md): 13 Dec 2026, the homepage Levels section on the dashboard's wavy paper sheet. Not reviewed by the owner.
- [`homepage-toolbelt-like-levels.md`](homepage-toolbelt-like-levels.md): 13 Dec 2026, the homepage Toolbelt section drawn with the same sheet classes as Levels. Not reviewed by the owner.
- [`homepage-levels-plain-copy.md`](homepage-levels-plain-copy.md): 13 Dec 2026, plainer Levels and rewards copy. Its last section lists one open owner item.

## Participant platform: shell, paper style and foundation

- [`redesign-phase-1-shell.md`](redesign-phase-1-shell.md): the current shell spec. Left sidebar (a drawer on narrow screens), account panel and the one modal.
- [`redesign-phase-2-wizard.md`](redesign-phase-2-wizard.md): the project creation wizard, inside the phase 1 shell. `project-create.md` is the later flow for every builder.
- [`m1-platform-shell.md`](m1-platform-shell.md): the M1 participant shell, builder overview and admin basics. Partly superseded: navigation is in `redesign-phase-1-shell.md`, and staff moved to the reviewer site. Track page and overview decisions still stand.
- [`dashboard-minimal-pass.md`](dashboard-minimal-pass.md): the 18 Nov 2026 dashboard pass (fewer boxed buttons, calmer Ledger and Shop, raised small-text tiers). Where a later brief differs, the later brief wins.
- [`sidebar-core-box.md`](sidebar-core-box.md): the builder's depth as a drill core at the foot of the sidebar and drawer. Not reviewed by the owner.
- [`impersonation-safety.md`](impersonation-safety.md): persistent staff-impersonation warning, read-only status and end action.
- [`boxed-paper-ui.md`](boxed-paper-ui.md): owner decision, 3 Dec 2026: the same layout with wavy-edged paper boxes instead of dividers.
- [`zine-theme.md`](zine-theme.md): the Field Zine theme for participant pages (3 Dec 2026). The values are in [the theme document](../../docs/design/system/ui-theme.md).
- [`shared-paper-controls.md`](shared-paper-controls.md): shared paper control rules (3 Dec 2026). Filter sort details are in `shop-paper-v2.md`.
- [`paper-platform-v2.md`](paper-platform-v2.md): owner-approved paper platform decisions (5 Dec 2026), including the 15px platform body text.
- [`page-tops-paper-v2.md`](page-tops-paper-v2.md): the page tops for Projects, Profile and tool pages on paper (5 Dec 2026).
- [`forms-page.md`](forms-page.md): signed-in participant form at `/form/[key]`.
- [`hackatime-link-consent.md`](hackatime-link-consent.md): the optional, consent-first Hackatime connection and project mapping states in the project wizard.
- [`hca-sign-in-hardening.md`](hca-sign-in-hardening.md): Hack Club Auth sign-in availability and callback error states.
- [`pilot-admission-state.md`](pilot-admission-state.md): Account eligibility and participant-write admission state.
- [`placeholders-and-funding.md`](placeholders-and-funding.md): the not-connected placeholders and the Hardware funding card. Not reviewed by the owner.
- [`participant-release-data.md`](participant-release-data.md): production data honesty for profile progress, track pages, Community previews and the provisional Shop catalog.
- [`era-points-and-expeditions-honesty.md`](era-points-and-expeditions-honesty.md): Era points from approved project rows, and sample Expeditions closed in production (8 Dec 2026).
- [`participant-ui-audit-followup.md`](participant-ui-audit-followup.md): participant Projects, Project and Shop audit fixes (19 Nov 2026).
- [`participant-page-rows.md`](participant-page-rows.md): scoped page rows for the participant platform outside Community. Its status line says the work was on a branch and not committed; confirm before reuse.
- [`workbench-primitives.md`](workbench-primitives.md): the `components/ui` primitives, the shell and brand split, and the scale tokens (27 Nov 2026 stage P1a).
- [`workbench-type-roles.md`](workbench-type-roles.md): type roles for the participant platform: Plex Sans for reading, Plex Mono for data, the pixel face for stamps only (27 Nov 2026 stage P0d).
- [`workbench-nav-display.md`](workbench-nav-display.md): the grouped sidebar, the account menu, the reserved accessibility rail and the fixed tab on participant pages (22 Nov 2026 stages P0b and P0c).
- [`workbench-flows.md`](workbench-flows.md): focus-shell tasks with a back control, one primary action and field errors (stage P1c and P1d).
- [`workbench-account.md`](workbench-account.md): the account area: profile tabs, settings tabs and one ledger idiom (27 Nov 2026).
- [`workbench-discover.md`](workbench-discover.md): Explore, Ideas and the visitor Review Queue on the shared primitives (27 Nov 2026). Its Community parts are superseded by `community.md`.
- [`workbench-projects.md`](workbench-projects.md): the Projects area on the shared primitives, the Now line and the first-empty Projects state (27 Nov 2026).
- [`workbench-shop.md`](workbench-shop.md): the Shop, Expeditions and Orders on the shared primitives (28 Nov 2026).
- [`zine-shop-account.md`](zine-shop-account.md): page structure of the Shop and account pages on the zine classes (3 Dec 2026). Its Shop parts are superseded by `shop-paper-v2.md`.

## Participant platform: projects and project pages

- [`project-create.md`](project-create.md): 9 Dec 2026, one flow and one track step for every builder; the compact page is retired. The step progress is a mine rail with the ore cart.
- [`project-page-loadout.md`](project-page-loadout.md): the owner project page as a loadout (direction B, 10 Dec 2026). The page in code follows it.
- [`project-workbench-page.md`](project-workbench-page.md): the owner project page as a build sheet (3 Dec 2026). Kept until the owner confirms which direction ships.
- [`project-pages-stasis.md`](project-pages-stasis.md): titled panels for project headers, overview, tabs, journal, ship and privacy, the public project, comments, covers and collaborators (29 Nov 2026). The owner-page area (area A) is superseded by `project-page-loadout.md`.
- [`project-pages-journal.md`](project-pages-journal.md): journal work areas on the project pages.
- [`projects-zine-layout.md`](projects-zine-layout.md): page structure of the Projects area on the zine classes (3 Dec 2026). Its owner-page part is superseded by `project-page-loadout.md`.
- [`ship-record-fields-fit-gate.md`](ship-record-fields-fit-gate.md): scoped project and ship fields, plus the LOADOUT Fit Gate outcome panel (10 Dec 2026).
- [`lapse-recording-gate.md`](lapse-recording-gate.md): Hardware journal recording management, the ship requirement and reviewer-only links (8 Dec 2026).

## Participant platform: profile, Toolbelt, Shop, Orders and Expeditions

- [`profile-and-toolbelt.md`](profile-and-toolbelt.md): the profile and Toolbelt contract (16 Nov 2026): data, rules and screens. Sections 3.14 and 3.15 (the Toolbelt UI) are replaced by section F of `stardance-layout.md`.
- [`stardance-layout.md`](stardance-layout.md): layout for the project page, Explore and Shop, and the search-first Toolbelt (16 Nov 2026). Section F, the Toolbelt, is in use. The Shop and Explore parts are superseded by the workbench and paper briefs.
- [`redesign-profile.md`](redesign-profile.md): the profile's wide header and internal tabs, with the heatmap rules.
- [`redesign-shop.md`](redesign-shop.md): the Shop as a parts counter (16 Nov 2026). The price box order still applies; the layout is superseded by the workbench and paper briefs.
- [`shop-loadout-feel.md`](shop-loadout-feel.md): 11 Dec 2026, Shop, Expeditions and Custom Orders in line with the field zine. Not reviewed by the owner.
- [`shop-paper-v2.md`](shop-paper-v2.md): the Shop find line and wishlist on the paper platform (5 Dec 2026).
- [`order-ore-cart.md`](order-ore-cart.md): the order steps as a mine rail with an ore cart, in the Orders list and the order page (9 Dec 2026). Not reviewed by the owner.
- [`buyer-tracking-line.md`](buyer-tracking-line.md): the tracking or grant-reference entry in the buyer's order metadata (22 Nov 2026). Staging only; no live fulfilment claim.
- [`expeditions.md`](expeditions.md): Expeditions, Events, Referrals and Orders (6 Nov 2026). The list and detail parts are superseded by the workbench Shop brief; the Referrals and Events parts stay.
- [`custom-orders.md`](custom-orders.md): scoped request, review, quote and acceptance flow for custom orders.

## Participant platform: Explore, Ideas, Ledger, Focus and Community

- [`explore-loadout-feel.md`](explore-loadout-feel.md): 11 Dec 2026, Discovery screens with track drawing on the level sheet, depth wording on project cards and one filled button on a public project.
- [`ideas-pinboard.md`](ideas-pinboard.md): Ideas on the Pixl-style board (3 Dec 2026), at `/dashboard/ideas` and `/dashboard/ideas/[id]`. Not reviewed by the owner.
- [`ledger-receipt-roll.md`](ledger-receipt-roll.md): the Ledger tally and receipt roll (3 Dec 2026).
- [`focus-loadout-feel.md`](focus-loadout-feel.md): 12 Dec 2026, focus tasks (Ship, the journal writer, the signed-out gate) and sign-in. Not reviewed by the owner.
- [`community.md`](community.md): the read-only Community hub: four tabs, news, goals, leaderboard and Era (3 Dec 2026). Builders cannot talk to each other here.
- [`community-goals-management.md`](community-goals-management.md): owner-managed Community goal records (9 Dec 2026). No goal rows are seeded.
- [`community-era-poster.md`](community-era-poster.md): the This Era page layout (5 Dec 2026).

## Reviewer site (staff only)

The v1 reviewer briefs (the round 4 parity tables for People, Content and Operations, and the egg restyle) were removed on 13 Dec 2026. The v2 briefs from the 6 Dec 2026 desk rebuild are current.

Read `reviewer-shell-v2.md` for the shell and layout, the v2 briefs for pages, `reviewer-roles.md` for role gating, and `reviewer-pixl-port.md` for the port source and the current Pixl pin.

- [`reviewer-pixl-port.md`](reviewer-pixl-port.md): the port of Pixl's internal dashboard (owner, 16 Nov 2026). The desk was rebuilt on 6 Dec 2026 (see the v2 briefs); this brief records the port source and the Pixl pin.
- [`reviewer-shell-v2.md`](reviewer-shell-v2.md): the reviewer shell: an owner sidebar, and a slim bar for everyone else (6 Dec 2026).
- [`reviewer-form-v2.md`](reviewer-form-v2.md): the single review page and its form (6 Dec 2026).
- [`reviewer-queues-v2.md`](reviewer-queues-v2.md): the reviewer worklists, history and settings tools (6 Dec 2026).
- [`reviewer-operations-v2.md`](reviewer-operations-v2.md): Operations on the reviewer desk: notify, ideas, tickets (6 Dec 2026).
- [`reviewer-people-v2.md`](reviewer-people-v2.md): people and moderation pages (6 Dec 2026).
- [`operations-airbridge.md`](operations-airbridge.md): the Operations dashboard and Airbridge preview on the reviewer desk (19 Nov 2026).
- [`reviewer-roles.md`](reviewer-roles.md): the role levels ported from Pixl and how they gate each page. The rules live in code and tests.
- [`reviewer-desk-contrast.md`](reviewer-desk-contrast.md): brighter colours that still read on the staff desk. Colour carries status; words stay readable.
- [`reviewer-desk-parity.md`](reviewer-desk-parity.md): one track per project on the reviewer desk, and the Pixl review features the desk lacked, on sample data. Its look and layout yield to `reviewer-pixl-port.md`.
- [`reviewer-desk-staging-honesty.md`](reviewer-desk-staging-honesty.md): the 22 Nov 2026 staging pass on the reviewer desk: LOADOUT wording, sample data and not-connected notes, keyboard shortcuts. Not reviewed by the owner.
- [`reviewer-site.md`](reviewer-site.md): the base brief for the separate reviewer host: rules, roles and sample data, with the round 4 parity notes.
- [`reviewer-moderation.md`](reviewer-moderation.md): Reports, Violations, Bans and Audit log (round 4 parity notes; page ownership rules).
- [`fulfilment-desk.md`](fulfilment-desk.md): the slim LOADOUT-owned fulfilment desk (14 Dec 2026): one list, one order page, the roster, HCA addresses. Replaces the round 4 Pixl-ported Fulfilment group.
- [`reviewer-own-order.md`](reviewer-own-order.md): owners may fulfil their own eligible orders; other fulfillers remain refused.
- [`reviewer-age-exceptions.md`](reviewer-age-exceptions.md): the owner-only flow for live age-exception records (9 Dec 2026).
- [`reviewer-evidence-real-data.md`](reviewer-evidence-real-data.md): evidence provenance for Hackatime and Lapse on review, project and player details (8 Dec 2026).
- [`reviewer-production-data-seams.md`](reviewer-production-data-seams.md): live reviewer records stay database-backed; sample-only screens and mutations are explicitly gated (8 Dec 2026).

## Proposals

- [`research-mode-builder-benefit.md`](research-mode-builder-benefit.md): proposal only. Do not publish or implement a Research Mode XP bonus unless the canonical product and economy plans say so.

## Replacement pairs

| Newer brief | Replaces | Scope |
|---|---|---|
| `redesign-phase-1-shell.md` | navigation in `m1-platform-shell.md` | Left sidebar, drawer, account panel, one modal |
| `redesign-profile.md` | the two-column profile layout (removed) | Heatmap rules stay in this brief |
| `stardance-layout.md` section F | sections 3.14 and 3.15 of `profile-and-toolbelt.md` | Toolbelt UI; rules and 3.16, 3.17 stay |
| `project-page-loadout.md` | the owner-page layout in `project-workbench-page.md` and `project-pages-stasis.md` area A | Direction B. The owner confirms which direction ships |
| `reviewer-shell-v2.md` and the v2 reviewer briefs | the round 4 reviewer parity briefs and the egg restyle (removed) | Reviewer shell, pages, forms and queues |
| `reviewer-desk-parity.md` | "drop" rows in `reviewer-site.md` | Heartbeat, celebration, AI draft, AI time, other-YSWS check, reviewer perks |
| `ideas-pinboard.md` | the earlier Ideas board brief (removed) | Ideas page structure |
| `review-queue-paper-pipeline.md` | the earlier Review Queue pipeline brief (removed) | Pipeline summary under the search |
| `ledger-receipt-roll.md` | the Ledger paragraph of the earlier Explore brief (removed) | Ledger tally and receipt roll |
| `explore-loadout-feel.md` | the earlier Explore briefs (removed) | Explore screens |
| `shop-paper-v2.md` | the earlier Shop catalog and filter briefs (removed) | Shop find line and wishlist |
| `dashboard-minimal-pass.md` | small-text tiers and boxed buttons in earlier participant briefs | 18 Nov 2026 pass; the earlier briefs remain as records |
| `workbench-nav-display.md` | the 12-link grouped sidebar and the account menu as the only home of Profile, Ledger and Settings | 22 Nov 2026 workbench stage P0b and P0c |
| `workbench-primitives.md` | ad-hoc buttons, fields, banners and tabs in participant briefs | 27 Nov 2026 workbench stage P1a |
| `workbench-type-roles.md` | the pixel and dot faces on platform navigation, buttons and labels | 27 Nov 2026 workbench stage P0d |
| `workbench-account.md` | the two-column no-tab profile, the inline Display section and the ad-hoc tabs on Ledger, Notifications and Referrals | 27 Nov 2026 account area |
| `workbench-shop.md` | the framed Shop cards, the modal equip dialog and boxed order chips | 28 Nov 2026 workbench stage 4 |
| `workbench-discover.md` | the Explore, Ideas and Review Queue parts of earlier participant briefs | 27 Nov 2026; Community is covered by `community.md` |
| `workbench-projects.md` | the Projects list, owner project page, project cards and track pages in earlier participant briefs | 27 Nov 2026 workbench stage 4 |
| `workbench-flows.md` | the lock-in sweep and hatching in the wizard, and sign-in inside or beside the shell | 27 Nov 2026 workbench stage P1c and P1d |
| `homepage-toolbelt-like-levels.md` | the Toolbelt section layout on the public homepage | 13 Dec 2026; the rejected bridge test is in git history |
| `community.md` | the Community parts of earlier participant briefs | 3 Dec 2026 four-tab contract |
