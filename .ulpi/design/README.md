# LOADOUT design briefs index

[`DESIGN.md`](DESIGN.md) is the tool-compatible entrypoint and links to the canonical [design system](../../docs/design/system/design-system.md), which is the only current source for tokens, type, colour, grain, rulers, icons and motion. The records below hold what was decided and built. A record does not authorize a change, and where a record disagrees with the design system, the design system wins.

On 25 Oct 2026 the 43 separate briefs were merged into the seven records in the first table. Each section keeps its original text and names the brief it came from. Links to plans removed on 25 Oct now read "removed". Briefs written after that date are separate files, listed in the groups below.

Index restructured 20 Nov 2026 (working entry, not an owner decision): every brief in this folder is listed once, grouped by surface. Where a newer brief replaces part of an older one, the older row says so and the older brief stays as a historical record. Nothing was deleted or rewritten. Status words come from each brief's own header; most participant and reviewer briefs say "not reviewed by the owner yet".

## Public site, brand and accessibility (merged records)

| Record | Covers | Briefs |
|---|---|---|
| [`accessibility-record.md`](accessibility-record.md) | Accessibility standard, remediation, field panel, display preferences, colour-vision palettes, Docs colour follow-up | 9 |
| [`homepage-copy-record.md`](homepage-copy-record.md) | Homepage voice and copy, depth-navigation copy, Community Era overview, who's behind LOADOUT, IRL concept card, organizer copy, the "less vibed" pass | 8 |
| [`homepage-layout-motion-record.md`](homepage-layout-motion-record.md) | Homepage clarity **(proposed, not authorized)**, hero atmosphere, corner brackets, depth darkness and labels, floating motion, Stasis motion, Pixl tab motion, Docs tag and Era refresh | 9 |
| [`mole-record.md`](mole-record.md) | Orry the mole: look, behaviour, moods and sequences | 2 |
| [`prize-record.md`](prize-record.md) | Prize belt, loop spacing, prize photos | 3 |
| [`brand-and-type-record.md`](brand-and-type-record.md) | Logo and helmet mark, share preview, custom cursor, open C in the pixel font, pixel icons, the Ore currency | 6 |
| [`site-navigation-record.md`](site-navigation-record.md) | Compact mobile nav, Docs guides drawer, 404 and cave-in pages, Era footer, FAQ readability, community links | 6 |

Separate public-site files:

- [`mole-timer-lifecycle.md`](mole-timer-lifecycle.md): internal lifecycle contract for the homepage mascot's one-shot timers; preserves its appearance and interaction.
- [`koi-engine-retry.md`](koi-engine-retry.md): retry contract for loading the opt-in ambient koi engine after a failed request.
- [`public-css-hygiene.md`](public-css-hygiene.md): cascade-safe removal of repeated homepage and accessibility declarations.
- [`prize-numbers.md`](prize-numbers.md): the prize and Ore number readouts in Jersey 10. Works with `prize-record.md`; listed separately because it was written after the merge plan. Header status reads "in progress ... uncommitted" (Oct 2026) and has not been refreshed.
- [`irl-ticket-prize.md`](irl-ticket-prize.md): the Düsseldorf IRL ticket as one limited item in the shop belt, not open for registration. Same status note as `prize-numbers.md`.
- [`review-queue.md`](review-queue.md): the public Review Queue and participant navigation. Audit pass of 19 Nov 2026 is recorded in the brief.
- [`ui-audit-public.md`](ui-audit-public.md): public site, Docs and Review Queue audit fixes (19 Nov 2026).
- [`mine-marker-pass.md`](mine-marker-pass.md): 13 Dec 2026 — the Marker pass entrance (one depth-marker band sweeps down once per tab session on the homepage), the Konami and logo-tap shift stamp, the console greeting and the 404 lines for character names. Not reviewed by the owner.
- [`homepage-loadout-fit.md`](homepage-loadout-fit.md): 12 Dec 2026 — the homepage after the LOADOUT feel work: one filled button on the first screen, a 12px label floor, 44px nav controls, Toolbelt values labelled as working numbers, ASCII hidden in forced colours. Identity kept; paper sheets on the homepage left to the owner. Not reviewed by the owner.
- [`homepage-sheet-levels.md`](homepage-sheet-levels.md): 13 Dec 2026 — the homepage Levels section on the dashboard's wavy paper: a sheet with two flat compartments, a 20-cell level bar, ink `LV.n` figures and the platform's row style. Facts, numbers and effects unchanged. Not reviewed by the owner.
- [`homepage-less-vibed.md`](homepage-less-vibed.md): 12 Dec 2026 — a small pass on three critiques that the homepage reads as generated: the motion flag set before first paint, no hover on static cards, readable depth markers, one left edge, no counters that number nothing, the worked example as one line, restored owner-approved hero and Era lines. Test-blocked and owner items listed, unbuilt. Not reviewed by the owner.
- [`homepage-sheet-toolbelt.md`](homepage-sheet-toolbelt.md): 12 Dec 2026 — a bridge test: the homepage Toolbelt section drawn as the dashboard's wavy paper sheet, with the steps as slots and the rewards beside the Ore gem. Facts and effects unchanged; the slot count is not shown. Not reviewed by the owner.

- [`workbench-community-pass.md`](workbench-community-pass.md): Community navigation and page hierarchy pass (29 Nov 2026).

## Participant platform: shell, navigation and foundation

- [`sidebar-core-box.md`](sidebar-core-box.md): 9 December 2026 — the builder's depth as a drill core at the foot of the sidebar and drawer: approved hours by track and hours waiting for review. Not reviewed by the owner.
- [`impersonation-safety.md`](impersonation-safety.md): persistent staff-impersonation warning, read-only status, and end action.
- [Participant workbench paper sheets](boxed-paper-ui.md) — owner decision, 3 December 2026.
- [`projects-zine-layout.md`](projects-zine-layout.md): 3 December 2026: page structure and layout of the Projects area (list, project page and tabs, public view, track page, wizard, ship page, journal writer) on the zine classes.
- [`zine-theme.md`](zine-theme.md): 3 December 2026 — the Field Zine theme: page background, type, ornaments and page recipes from the sponsor zine. The values are in [the theme document](../../docs/design/system/ui-theme.md). Lets page layout follow those recipes, which `boxed-paper-ui.md` did not.
- [`m1-platform-shell.md`](m1-platform-shell.md): the M1 participant shell, builder overview and admin basics. Implemented on `feature/participant-platform-m1`. **Partly superseded:** the top-bar navigation is replaced by `redesign-phase-1-shell.md`, and the staff group moved to the reviewer site on 6 Nov 2026 (noted inside the brief). Track page and overview decisions in it still stand until a later brief changes them.
- [`redesign-phase-1-shell.md`](redesign-phase-1-shell.md): the current shell spec. Left sidebar (a drawer on narrow screens), account panel and the one modal. Replaces the navigation in `m1-platform-shell.md`; owner changes after phase 1 are listed in the brief.
- [`redesign-phase-2-wizard.md`](redesign-phase-2-wizard.md): the project creation wizard.
- [`project-create.md`](project-create.md): 9 December 2026 — one flow and one track step for every builder; the compact page is retired; Hardware lists build files, not a Lapse link; coding hours are a neutral waiting row. Not reviewed by the owner yet beyond the spec's four decisions. 10 Dec 2026: the step progress became a mine rail with the ore cart over the current step, and every step is centred (section Mine rail).
- [`hackatime-link-consent.md`](hackatime-link-consent.md): the optional, consent-first Hackatime connection and project mapping states in the project wizard.
- [`projects-empty-state.md`](projects-empty-state.md): 23 Nov 2026 — the zero-project page uses the full-size New project tile alone; the explanatory sentence is gone. Not reviewed by the owner.
- [`forms-page.md`](forms-page.md): signed-in participant form at `/form/[key]`, built on the existing Field Zine focus frame and `FormSubmission` model.
- The separate 22 Nov 2026 wizard focus-route brief (no shell, compact cards and a progress strip) was removed during the combined UI pass. Its no-shell layout is superseded by [`redesign-phase-2-wizard.md`](redesign-phase-2-wizard.md), which keeps the wizard inside the phase 1 shell; the proposed italic serif remained unapproved and is absent from the current brief.
- [`dashboard-minimal-pass.md`](dashboard-minimal-pass.md): the 18 Nov 2026 dashboard pass: fewer boxed buttons, calmer Ledger and Shop, raised small-text tiers. A later pass over the earlier participant briefs; where it differs on those points, it is the newer record.
- [`participant-ui-audit-followup.md`](participant-ui-audit-followup.md): participant Projects, Project and Shop audit fixes (19 Nov 2026).
- [`ui-audit-followup.md`](ui-audit-followup.md): public, participant and staff UI audit fixes (19 Nov 2026). Pair with `ui-audit-public.md` and `participant-ui-audit-followup.md`.

## Participant platform: profile, Toolbelt, projects, Explore and Shop

- [`project-workbench-page.md`](project-workbench-page.md): 3 December 2026: the owner project page rebuilt as a build sheet (identity and cover, route with the one next step, journal-led tabs, side rail), after Stasis layout shapes. Replaces the owner-page layout in the two older project briefs. Not reviewed by the owner.
- [`ship-record-fields-fit-gate.md`](ship-record-fields-fit-gate.md): scoped project and ship fields, plus the separate Stage 0 LOADOUT Fit Gate outcome panel (10 Dec 2026).
- [`project-pages-stasis.md`](project-pages-stasis.md): owner-requested titled Panels for project headers, overview, tabs, journal, ship/privacy, public project, comments, covers and collaborators (29 Nov 2026); shared brief for three parallel implementation areas.

- [`profile-and-toolbelt.md`](profile-and-toolbelt.md): the profile and Toolbelt contract (16 Nov 2026): data, rules and screens. **Partly superseded:** sections 3.14 and 3.15 (the Toolbelt UI) are replaced by section F of `stardance-layout.md`; sections 3.16 and 3.17 and the rules stay.
- [`stardance-layout.md`](stardance-layout.md): Stardance layout for the project page, Explore and Shop, and the search-first Toolbelt (16 Nov 2026). Replaces the Toolbelt UI sections of `profile-and-toolbelt.md`.
- [`profile-two-column.md`](profile-two-column.md): the two-column profile with the activity heatmap. **Layout superseded** by `redesign-profile.md`; its heatmap section stays true.
- [`redesign-profile.md`](redesign-profile.md): the profile's wide header and internal tabs. Replaces the layout in `profile-two-column.md`.
- [`redesign-shop.md`](redesign-shop.md): the Shop as a parts counter. Read with the Shop part of `stardance-layout.md` and the Shop notes in `dashboard-minimal-pass.md`.
- [`shop-hacker-items.md`](shop-hacker-items.md): catalog refresh (25 Nov 2026): new items, Apple pricing, replaced photos. Data and images only.
- [`shop-paper-catalog.md`](shop-paper-catalog.md): compact Shop toolbar, paper category tabs, inline discounts and product-card hierarchy (3 December 2026).
- [`ideas-board-refresh.md`](ideas-board-refresh.md): 29 Nov 2026 — the live Explore Ideas board, vote handling, search and sorting, submission flow, responsive layout and accessibility acceptance.

## Participant platform: Expeditions, Community, Events, Orders and placeholders

- [`custom-orders.md`](custom-orders.md): scoped request, review, quote and acceptance flow; uses the existing Field Zine and reviewer desk systems.
- [`expeditions.md`](expeditions.md): Expeditions, Events, Referrals and Orders (6 Nov 2026). **List and detail parts superseded** by `expeditions-redesign.md`; the Orders, Referrals and Events parts stay.
- [`expeditions-redesign.md`](expeditions-redesign.md): the Expeditions list and detail pages (17 Nov 2026). Replaces those parts of `expeditions.md`.
- [`community.md`](community.md): the read-only Community hub (news, goals, leaderboard, Era). Fixture-driven.
- [`placeholders-and-funding.md`](placeholders-and-funding.md): the not-connected placeholders and the Hardware funding card. Brief not reviewed by the owner.
- [`buyer-tracking-line.md`](buyer-tracking-line.md): the 22 Nov 2026 tracking or grant-reference entry in the buyer's order metadata box, read from the shipped-order row. Not reviewed by the owner.
- [`ui-leftovers.md`](ui-leftovers.md): 10 Dec 2026: five participant defects closed at their cause: the pixel face's f ligatures, approved hours, the Settings API tab at 320px, the Expeditions search hint and the order Items table at reading size 200. Not reviewed by the owner.
- [`ui-participant-polish.md`](ui-participant-polish.md): 10 Dec 2026: repair pass on the order rail in dark mode, narrow order screens, community goal overflow and buttons, public form spacing and the Toolbelt finder on phones. Not reviewed by the owner.
- [`shop-loadout-feel.md`](shop-loadout-feel.md): 11 Dec 2026: Shop, Expeditions and Custom Orders brought in line with the field zine: track colours as ink only, an ink step meter, quiet wishlist controls on cards, Ore prices and paper rows on Custom Orders, house sprites in empty states. Not reviewed by the owner.
- [`focus-loadout-feel.md`](focus-loadout-feel.md): 12 Dec 2026: the focus tasks (Ship, the journal writer, the signed-out gate) and sign-in: the gate pass sheet, plain checklist state words and the checks-left line, two-column AI choices, the ruled writing box and the Ore gem on the estimate. Not reviewed by the owner.
- [`order-ore-cart.md`](order-ore-cart.md): 9 Dec 2026: the order steps as a mine rail with an ore cart carrying the parcel, for every order state, in the Orders list and the order page. Replaces the numbered stage strip for orders. Not reviewed by the owner.

## Reviewer site (staff only; data scope is per-page)

Read `reviewer-pixl-port.md` first for look, layout and page structure. The other reviewer briefs record features, parity tables and history.

- [`reviewer-pixl-port.md`](reviewer-pixl-port.md): the current direction (owner, 16 Nov 2026): a 1:1 port of Pixl's internal dashboard, then remove and adjust. Replaces the hand-built LOADOUT-styled and egg-styled reviewer UIs; wins over `reviewer-desk-parity.md` and `reviewer-egg-restyle.md` for look, layout and page structure.
- [`reviewer-site.md`](reviewer-site.md): the base brief for the separate reviewer host, rules owner references and the round 4 parity with Pixl's internal dashboard. Its "drop" rows for heartbeat, celebration, AI draft, AI time, other-YSWS check and reviewer perks are superseded by `reviewer-desk-parity.md`.
- [`reviewer-desk-parity.md`](reviewer-desk-parity.md): one track per project on the reviewer desk and the platform, and the Pixl review features the desk lacked, on sample data. Brief written 15 Nov 2026; not reviewed by the owner. Look and layout parts yield to `reviewer-pixl-port.md`.
- [`reviewer-desk-staging-honesty.md`](reviewer-desk-staging-honesty.md): the 22 Nov 2026 staging pass on the reviewer desk and the Community pages: LOADOUT wording, Sample data and Not connected notes, palette fallback, keyboard shortcuts, a short approval celebration and clearer Community section dividers. Not reviewed by the owner.
- [`reviewer-data-seams.md`](reviewer-data-seams.md): scoped 24 Nov 2026 data-provenance brief for the reviewer moderation and fulfillment pages; preserves the existing UI while clarifying the live-order/staging-field boundary.
- [`reviewer-evidence-real-data.md`](reviewer-evidence-real-data.md): 8 Dec 2026 evidence provenance for Hackatime and Lapse on review, project, and player details.
- [`reviewer-age-exceptions.md`](reviewer-age-exceptions.md): 9 Dec 2026 scoped owner-only flow for live age-exception records; reuses existing validation, audit, and project-scope rules.
- [`reviewer-egg-restyle.md`](reviewer-egg-restyle.md): egg look with Pixl layout (16 Nov 2026). **Historical:** superseded the same day by Pixl's own design; see the "Superseded" section inside it.
- [`reviewer-queues-v2.md`](reviewer-queues-v2.md) records the reviewer worklists, history and settings tools.
- [`reviewer-roles.md`](reviewer-roles.md): the role levels ported from Pixl and how they gate each page. The rules live in code and tests.
- Round 4 page groups (7 Nov 2026, parity tables against Pixl's internal dashboard; page structure may since have changed under `reviewer-pixl-port.md`):
  - [`reviewer-people.md`](reviewer-people.md): Players, Reviewers, Projects, Team and roles.
  - [`reviewer-content.md`](reviewer-content.md): Shop, Ideas, Show & Tell, Events, Community goals, Referrals, Expeditions, Forms.
  - [`reviewer-moderation.md`](reviewer-moderation.md): Reports, Violations, Bans, Audit log.
  - [`reviewer-fulfilment.md`](reviewer-fulfilment.md): the Fulfilment group (pipeline, fulfillers, tickets).
  - [`reviewer-own-order.md`](reviewer-own-order.md): owners may fulfil their own eligible orders; other fulfillers remain refused.
  - [`reviewer-operations.md`](reviewer-operations.md): what is left of Operations (Notify and Flags).
- [`operations-airbridge.md`](operations-airbridge.md): the Operations dashboard and Airbridge preview on the reviewer desk (19 Nov 2026). Newer than `reviewer-operations.md`, which covers only Notify and Flags.

## Proposals

- [`research-mode-builder-benefit.md`](research-mode-builder-benefit.md): **proposal only.** Do not publish or implement a Research Mode XP bonus unless the canonical product and economy plans say so.

## Replacement pairs at a glance

| Newer | Replaces | Scope |
|---|---|---|
| `redesign-phase-1-shell.md` | navigation in `m1-platform-shell.md` | Left sidebar, drawer, account panel, one modal |
| `redesign-profile.md` | layout in `profile-two-column.md` | Heatmap section of the older brief stays true |
| `expeditions-redesign.md` | list and detail parts of `expeditions.md` | Orders, Referrals and Events parts stay |
| `stardance-layout.md` section F | sections 3.14 and 3.15 of `profile-and-toolbelt.md` | Toolbelt UI; rules and 3.16, 3.17 stay |
| `reviewer-pixl-port.md` | look and layout of `reviewer-desk-parity.md` and `reviewer-egg-restyle.md` | The egg restyle is historical |
| `reviewer-desk-parity.md` | "drop" rows in `reviewer-site.md` | Heartbeat, celebration, AI draft, AI time, other-YSWS check, reviewer perks |
| `dashboard-minimal-pass.md` | small-text tiers, boxed buttons, Ledger and Shop styling in earlier participant briefs | 18 Nov 2026 pass; the older briefs remain as records |
| `workbench-quiet-canvas.md` | koi sentences in the platform shell and ASCII notes in earlier participant briefs | P0a: no ambient koi on work screens; opt-in Ambient koi preference |
| `workbench-nav-display.md` | the 12-link grouped sidebar, the account menu as the only home of Profile, Ledger and Settings, the reserved accessibility rail and the fixed tab on participant pages | 22 Nov 2026 workbench stage P0b and P0c; the tab stays on the homepage, the public Docs and the visitor Review Queue |
| `workbench-primitives.md` | ad-hoc buttons, fields, banners and tabs in the participant briefs | 27 Nov 2026 workbench stage P1a PRs 1 and 2: `components/ui` primitives, the `shell` and `brand` split, scale tokens, one focus rule |
| `workbench-type-roles.md` | the pixel and dot faces on platform navigation, buttons, labels and titles, and the IBM Plex Mono reading rule in earlier participant briefs | 27 Nov 2026 workbench stage P0d; Plex Sans for reading, Plex Mono for data, the pixel face for stamps only |
| `workbench-account.md` | the two-column no-tab profile (`profile-two-column.md`), the Display section inline on Settings, and the ad-hoc buttons, tabs and banners on Ledger, Notifications and Referrals | 27 Nov 2026 workbench stage for the account area: profile tabs, settings tabs, one ledger idiom |
| `workbench-shop.md` | the framed Shop cards with hover lift, the modal equip dialog, boxed order chips and the expeditions.css order rules in earlier shop and expedition briefs | 28 Nov 2026 workbench stage 4: flat cards with an arrow, Status for availability, Equip as a Sheet, ruled Orders with a stage strip |
| `workbench-discover.md` | the Explore, Ideas, Community and Review Queue parts of earlier participant briefs (`community.md`, `stardance-layout.md`, `dashboard-minimal-pass.md`) | 27 Nov 2026 workbench stage: discover pages on the shared primitives; Community hub is a card grid |
| `workbench-projects.md` | the Projects list, owner project page (Journal, Toolbelt, Settings), project cards, stage strip, track pages and level strip in `projects-empty-state.md`, `project-column` and the earlier participant briefs | 27 Nov 2026 workbench stage 4 (projects): primitives, one feature stylesheet each, the Now line (P2a), the first-empty Projects state |
| `workbench-flows.md` | the lock-in sweep and hatching in the wizard, Ship as a project tab dialog, the journal writer and sign-in inside or beside the shell | 27 Nov 2026 workbench stage P1c and P1d; focus-shell tasks with a back control, one primary action and field errors |
| `hca-sign-in-hardening.md` | Hack Club Auth sign-in availability and callback error states | 8 Dec 2026 scoped implementation brief; preserves the existing focus frame and shared primitives |
| `review-queue-pixl.md` | the quiet pipeline summary under the Review Queue search | 29 Nov 2026 pipeline panel after Pixl's queue page |

## Lapse recording gate

- [`lapse-recording-gate.md`](lapse-recording-gate.md): Hardware journal recording management, the ship requirement, and reviewer-only links (8 Dec 2026).

The design system ([`docs/design/system/design-system.md`](../../docs/design/system/design-system.md)) and the asset catalog ([`docs/design/asset-catalog.md`](../../docs/design/asset-catalog.md)) remain the current visual references.
- [`pilot-admission-state.md`](pilot-admission-state.md): scoped Account eligibility and participant-write admission state; preserves the existing Field Zine layout.
- [`zine-shop-account.md`](zine-shop-account.md): 3 December 2026: page structure and layout of the Shop, orders, expeditions and account pages (ledger, profile, settings, notifications, referrals) on the zine classes.
- [`participant-release-data.md`](participant-release-data.md): production data honesty for profile progress, track pages, Community previews, and the provisional Shop catalog.
- [`era-points-and-expeditions-honesty.md`](era-points-and-expeditions-honesty.md): current Era points from approved project rows and production sample-data honesty (8 Dec 2026).

- [Reviewer production data seams](reviewer-production-data-seams.md): 8 Dec 2026 — live reviewer records stay database-backed; sample-only screens and mutations are explicitly gated. **Partly superseded:** Community Goals now read and write real `CommunityGoal` rows; see [Community goals management](community-goals-management.md).
- [Community goals management](community-goals-management.md): scoped 9 Dec 2026 — owner-managed CommunityGoal records appear on the participant Community page; no goal rows are seeded.
- [Discovery screens: LOADOUT feel pass](explore-loadout-feel.md): 11 Dec 2026, track drawing on the level sheet, depth wording on project cards, one filled button on a public project, the Ore gem on expedition rewards, shorter Explore covers on phones.
- [Homepage Toolbelt drawn like Levels](homepage-toolbelt-like-levels.md): 13 Dec 2026, the Toolbelt section reuses the Levels paper sheet, one shared definition in home.css; the Levels Track level bar is removed.
- [Homepage Levels copy in plainer words](homepage-levels-plain-copy.md): 13 Dec 2026, plainer Levels and rewards copy; two Toolbelt redraws were tried and rejected, so the Toolbelt is unchanged.
