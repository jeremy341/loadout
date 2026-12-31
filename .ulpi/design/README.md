# LOADOUT design briefs index

[`DESIGN.md`](DESIGN.md) is the tool-compatible entrypoint and links to the canonical [design system](../../docs/design/system/design-system.md), which is the only current source for tokens, type, colour, grain, rulers, icons and motion. The records below hold what was decided and built. A record does not authorize a change, and where a record disagrees with the design system, the design system wins.

Updated 15 Dec 2026 (docs refresh, D5). The briefs were merged into one record per area: six new area records, seven kept records, and the staff-stream briefs left as they were. Where a dated brief disagreed with the code on this base, the code won. The 67 briefs removed on 15 Dec 2026 are listed by name in that commit's message (`git log`).

## Owner decisions that the briefs must match

- Levels run to LV.20 at about 275 approved hours in one track. The level discount reaches 20% at LV.20, with a 40% combined cap.
- Ore: 10 Ore per approved hour (`lib/platform/review-rules.ts`). Visitors see Ore only. The internal money conversion is kept out of this repository [owner: confirm].
- Each project has one track. Research Mode is a modifier, not a fifth track.
- Ages 13 to 18.
- No forum, threads or chat on Community. The shop takes no requests and has no voting.
- Platform body text is 15px. Docs and the homepage keep 16px.

## Working briefs

- [Home, project page and Shop layout](platform-layout-home-project-shop.md)
- [Homepage rotating ASCII](home-rotating-ascii.md)
- [Site motion](site-motion.md)
- [Docs sidebar sections](docs-sidebar-disclosures.md)
- [Accessibility modal refresh](accessibility-modal-refresh.md)
- [Docs sidebar sections](docs-sidebar-disclosures.md)
- [Accessibility modal refresh](accessibility-modal-refresh.md)

## Area records (new, 15 Dec 2026)

Written from the code on this base. Each names its routes and code, and says what is built and what is not.

| Record | Status | Covers | Code |
| --- | --- | --- | --- |
| [`homepage.md`](homepage.md) | Area record | Public homepage: page order, copy that is fixed, palette, the mine and depth, motion and effects, the entrance, the shift stamp, the console greeting, Levels and Toolbelt, responsive and accessibility, tests | `apps/landing/app/_components/home/`, `app/home.css` |
| [`platform-shell.md`](platform-shell.md) | Area record | The signed-in shell: top bar, navigation (nine links, six account items), core box, modals and drawers, empty and error states, controls and paper, page tops, data states, placeholders, impersonation, participant forms, not-found pages, atmosphere and text | `apps/landing/app/(platform)/dashboard/(shell)/layout.tsx`, `app/_components/platform/`, `lib/platform/nav.ts` |
| [`focus-and-sign-in.md`](focus-and-sign-in.md) | Area record | Focus pages (the wizard, Ship, the journal writer, sign-in), the five-step wizard and its keyboard rules, the sign-in gate and admission | `app/(platform)/dashboard/(focus)/`, `app/_components/platform/focus.css`, `signin.css` |
| [`projects.md`](projects.md) | Area record | The projects list, the owner project page, create, the Hackatime link, the ship record fields, the journal, Lapse recording, the public project and the track page | `app/(platform)/dashboard/(shell)/projects/`, `app/_components/platform/ProjectLoadout.tsx` |
| [`explore.md`](explore.md) | Area record | Explore and its search, the public project, the Ideas board, the public Review Queue, accessibility | `app/(platform)/dashboard/(shell)/explore/`, `ideas/`, `app/review-queue/` |
| [`shop-and-money.md`](shop-and-money.md) | Area record | The Shop hub and item, the wishlist, Expeditions, Orders and the order rail, buyer tracking, Custom Orders, the Ledger, Referrals | `app/(platform)/dashboard/(shell)/shop/`, `orders/`, `custom-orders/`, `ledger/`, `referrals/` |

## Kept records

| Record | Status | Covers |
| --- | --- | --- |
| [`community.md`](community.md) | Kept, rewritten 15 Dec 2026 | The three-tab Community section: This Era (the poster layout and the Era rules), News, Events and Show & Tell, Leaderboard |
| [`profile-and-toolbelt.md`](profile-and-toolbelt.md) | Kept, rewritten 15 Dec 2026 | The profile, its tabs and heatmap, and the Toolbelt finder and its slots |
| [`prize-record.md`](prize-record.md) | Kept, rewritten 15 Dec 2026 | The prize belt, its six example cards, the loop and its pauses, the photos. Card list open (see the file) |
| [`mole-record.md`](mole-record.md) | Kept, rewritten 15 Dec 2026 | The homepage mascot: look, behaviour, timers and tuning |
| [`brand-and-type-record.md`](brand-and-type-record.md) | Kept, rewritten 15 Dec 2026 | Logo and mark, the pixel face, ligature rules, the custom cursor, icons, the Ore currency |
| [`site-navigation-record.md`](site-navigation-record.md) | Kept, trimmed 15 Dec 2026 | The compact mobile nav, the Docs guides drawer and sidebar, the 404 and cave-in pages (including the names), the Era and footer panel, FAQ readability, community links |
| [`accessibility-record.md`](accessibility-record.md) | Kept, trimmed 15 Dec 2026 | The WCAG 2.2 AA standard, the automated and manual checks, the preferences, the colour-vision palettes |

## Other records

| Brief | Status | Note |
| --- | --- | --- |
| [`ship-record-fields-fit-gate.md`](ship-record-fields-fit-gate.md) | Staff stream, reviewer half only | The LOADOUT Fit Gate panel. Built in `reviewer-dash`. The participant fields moved to `projects.md` on 15 Dec 2026 |
| [`research-mode-builder-benefit.md`](research-mode-builder-benefit.md) | Proposal: planned, not built | A Research Mode bonus needs the owner's approval first (open decision in `plans/ROADMAP.md`) |
| [`pixl-style-journals.md`](pixl-style-journals.md) | Scoped brief, 20 Dec 2026 | Journals are optional and work as Pixl's do: the writer, the project journal, the ship checklist and the verdict form's credit line |
| [`reviewer-mcp.md`](reviewer-mcp.md) | Scoped brief, 21 Dec 2026 | The reviewer site's MCP access page (Pixl's `/mcp`), its owner rail entry and the Settings line |
| [`platform-paper-refresh.md`](platform-paper-refresh.md) | Scoped brief, 21 Dec 2026 | The participant shell in the homepage look, the new home page at `/dashboard` and Projects |
| [`platform-lamp-and-track-page.md`](platform-lamp-and-track-page.md) | Scoped brief, 30 Dec 2026 | The pointer lamp and darker edges on every platform frame, and the track page with its Field Requisition tickets | `components/shell/PlatformLamp.tsx`, `styles/platform/lamp.css`, `app/_components/platform/TrackView.tsx` |
| [`reviewer-reship-clarity.md`](reviewer-reship-clarity.md) | Scoped brief, 21 Dec 2026 | A re-shipped ship shows one Update card, folds earlier journal entries and check results away, and the desk drops controls that did nothing |
| [`reviewer-evidence.md`](reviewer-evidence.md) | Scoped brief, 21 Dec 2026 | Real ships' commits, diffs and README from GitHub, co-author lines, re-running the evidence and dismissable evidence flags |
| [`reviewer-fields-deflation.md`](reviewer-fields-deflation.md) | Scoped brief, 21 Dec 2026 | Per-person hours on team ships and owner-defined review questions |
| [`reviewer-staff-shop.md`](reviewer-staff-shop.md) | Scoped brief, 21 Dec 2026 | The staff Shop and Item details pages on the real catalogue: shown, units left and price |
| [`reviewer-hub-tabs.md`](reviewer-hub-tabs.md) | Scoped brief, 21 Dec 2026 | The owner rail as 14 links, with related pages as tabs on a hub |
| [`reviewer-desk-real-ships.md`](reviewer-desk-real-ships.md) | Record, 23 Dec 2026 | Desk pages that only worked on sample data: history, the Reviewed tab, project actions, forms, age exceptions, settings and the public queue bar |
| [`reviewer-desk-cleanup.md`](reviewer-desk-cleanup.md) | Scoped brief, 23 Dec 2026 | One data note per page, a desk not-found page, stacked tables and one-row phone bar, a quieter double-dip banner and consistent confirms |

## Staff-stream briefs (open or untouched)

These belong to the reviewer desk and the staff stream. They were not edited in the 15 Dec 2026 refresh. No brief named `reviewer.md` exists. The Custom Orders reviewer rules are in [shop-and-money.md](shop-and-money.md), section 8; no reviewer brief covers them separately.

| Brief | Status |
| --- | --- |
| [`reviewer-pixl-port.md`](reviewer-pixl-port.md) | Untouched. The port source and the Pixl pin |
| [`reviewer-shell-v2.md`](reviewer-shell-v2.md) | Untouched |
| [`reviewer-form-v2.md`](reviewer-form-v2.md) | Untouched |
| [`reviewer-queues-v2.md`](reviewer-queues-v2.md) | Untouched |
| [`reviewer-operations-v2.md`](reviewer-operations-v2.md) | Untouched |
| [`reviewer-people-v2.md`](reviewer-people-v2.md) | Untouched |
| [`reviewer-roles.md`](reviewer-roles.md) | Untouched |
| [`reviewer-site.md`](reviewer-site.md) | Untouched |
| [`reviewer-moderation.md`](reviewer-moderation.md) | Untouched |
| [`fulfilment-desk.md`](fulfilment-desk.md) | Fulfilment desk rebuild |
| [`reviewer-own-order.md`](reviewer-own-order.md) | Untouched |
| [`reviewer-age-exceptions.md`](reviewer-age-exceptions.md) | Untouched |
| [`reviewer-evidence-real-data.md`](reviewer-evidence-real-data.md) | Untouched |
| [`reviewer-production-data-seams.md`](reviewer-production-data-seams.md) | Untouched |
| [`reviewer-desk-contrast.md`](reviewer-desk-contrast.md) | Untouched |
| [`reviewer-desk-parity.md`](reviewer-desk-parity.md) | Untouched |
| [`reviewer-desk-staging-honesty.md`](reviewer-desk-staging-honesty.md) | Untouched |
| [`operations-airbridge.md`](operations-airbridge.md) | Untouched |
| [`community-goals-management.md`](community-goals-management.md) | Untouched. Owner-managed goal records |
| [`open-review-findings.md`](open-review-findings.md) | New, 25 Dec 2026. Fraud-score switch on the desk and the other open review fixes |
| [`stasis-journals.md`](stasis-journals.md) | Scoped brief, 30 Dec 2026 | The journal writer and the entry page follow Stasis: inline photos placed where the builder wants them, and journal photos on the Hack Club CDN |

## Where the rest lives

- [`DESIGN.md`](DESIGN.md): the entrypoint and the brief rules.
- [`docs/design/system/design-system.md`](../../docs/design/system/design-system.md): tokens, type, colour, grain, rulers, icons and motion.
- [`docs/design/system/ui-theme.md`](../../docs/design/system/ui-theme.md): the Field Zine theme for participant pages.
- `plans/`: the public roadmap (`plans/ROADMAP.md`). The full product plans are kept internal, outside the public repository.
