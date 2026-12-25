# Source decisions

Paths in source rows are relative to their upstream repository root; local roots are `references/pixl/`, `references/ysws-template/`, and `references/stardance/`.

Each row records a source-derived idea considered for LOADOUT. Exact commit/license bases are in the source bases section of [reference-audits.md](reference-audits.md). Current LOADOUT decisions are owned by Plans 01, 02, 11 and 15 (internal plans, no longer in this repo; the public summary is `plans/ROADMAP.md`) (Plan 22 removed 25 Oct 2026); later owner decisions supersede earlier “not adopted” or “not decided” rows. The four repositories remain pinned submodules. A temporary Pixl subset was verified in Stage A and replaced in Stage B; the final landing adapts only its composition and scrolling/navigation/motion patterns. YSWS Template, Stardance, and Stasis code/media remain reference-only in the rows below, and no source code from them is copied yet. Update 2026-10-20: the owner states reuse of all four references is permitted (evidence pending); see "Owner decisions — 2026-10-20" below. The final landing source and target paths are kept in the port record outside this repository.

The source name in each row maps to these exact versions and permission bases:

- Pixl: pin `ac9f0b46ac594be3a7fd712851408311662ce544` (latest upstream `main`, 13 Dec 2026). The committed gitlink and `reference-pins.tsv` record this commit; earlier copies were taken from `8141b992e92e05583246fd914c63a101100f6fe4`. Root MIT license, copyright (c) 2026 Pixl. MIT does not cover `apps/pixorpheus` (AGPL-3.0) or third-party or purchased art, product photos, brand assets and fonts; see ATTRIBUTION.md.
- YSWS Template: SHA 1ac191fa5eee1e57983b29ab7101f700c166e207; no root license or README, no repository license metadata, backend package metadata UNLICENSED. Owner-stated reuse permission 2026-10-20 (evidence pending).
- Stardance: SHA 5b6bfb86462e0edc68592d6985168d09543f00d5; no LICENSE file and no repository license metadata. The 2026-10-20 update adds a community poll flow, recorded as reference-only. Owner-stated reuse permission 2026-10-20 (evidence pending); the poll flow is still not selected.
- Stasis: SHA 7a230ced9ad793f0ad4cda30a7d71c02a58da6b6; no root LICENSE file and no repository license metadata at the pin (checked 2026-10-11). Reuse permission reported by the project owner on 2026-10-11; see ATTRIBUTION.md.

## Owner decisions — 2026-10-20

Recorded for the first participant-platform shell port. The owner stated these decisions on 2026-10-20. The preview was removed from the repository on 2026-10-20; this section and its links are archived records. Implementation detail is in `pixl-platform-port-map.md` (removed; see git history) and `participant-platform-shell.md` (removed; see git history).

### 1. Reuse permission for all four references (owner statement, evidence pending)

- **Statement.** The owner says they have obtained permission from all the reference owners (Pixl, Stardance, Stasis and the YSWS Template) to reuse their material. Scope: all four references, code and design, for LOADOUT. Stated 2026-10-20.
- **Status.** An owner statement. It is not verified and no written grant is in the repository.
- **TODO (owner):** attach or link the written grants: who granted permission for each reference, when, and where it is recorded. Do not reconstruct this from memory. The existing partial records (the 2026-10-11 Stasis reply and the 2026-10-14 Pixl Slack message in [ATTRIBUTION.md](ATTRIBUTION.md)) still lack sender, date and link.
- **Working rule until evidence is attached.** Reuse of the four references is permitted by owner-stated permission. Copied files are still logged with source path and SHA (the port map for the platform), and any notice a file carries is kept. Permission to copy is not a decision to adopt the other project's rules, currency, copy or branding; the rows below and the numbered plans still decide that.
- **Pixl keeps its true licence facts.** MIT, "Copyright (c) 2026 Pixl", except `apps/pixorpheus` (AGPL-3.0) and third-party or purchased art, product photos, brand assets and fonts (Phantom Sans and similar), which MIT does not cover. Those stay excluded unless the owner confirms the permission covers them. Open question for the owner.
- **Rows that said "reference only", "no reuse permission" or "no licensed implementation reuse"** for the YSWS Template, Stardance or Stasis are read as: reuse permitted by owner-stated permission (evidence pending). Their treatment column still governs what LOADOUT does with the idea. The Stasis "NOT ADOPTED" and "UNDECIDED" rows are product decisions and stay until the owner reverses them.

### 2. First platform port: direction

- **Copy Pixl's participant shell.** Structure and code, minus the game and everything coupled to it. Restyle with the LOADOUT design system: LOADOUT tokens, type, square corners and pixel signage. Pixl colours, fonts, logo and images do not carry over.
- **New app.** The shell lived in `apps/platform`, a separate Next app from `apps/landing`. A modular monolith behind it comes later (draft plan, Phase 0 still open).
- **23 tabs, all routed.** The shell shipped all 23 tabs from `apps/platform/components/shell/nav-data.ts` (Build 6, Community 7, Gear 6, You 4; Pixl's Report tab excluded). Each tab routed to an honest "not available yet" page until its module read real LOADOUT records. Superseded the same day by item 6: every internal tab is now a working preview feature on sample data.
- **Override of the draft plan, first milestone only.** The draft spec, the draft plan and `plans/proposals/future-platform-ui.md` (internal proposal, no longer in this repo) say not to show navigation to unimplemented modules. For this milestone only, the owner instructed otherwise. After this milestone the rule applies again: a tab either gets a working route or leaves the navigation. No product policy changes. Item 6 widens the override for the preview milestone and records how it ends.
- **Slack.** The scope post to `#loadout-development` has not been sent; no Slack tool was available. A maintainer must post it (see [WORKFLOW.md](../development/WORKFLOW.md)).
- **Not in this change.** Sign-in, data, a backend, and the full Accessibility preferences dialog (the shell links to the landing's accessibility page; only `loadout-theme` is shared).

### 3. Resolution: Pixl server rows read differently in two documents

This file marks `apps/server/src/routes/auth.ts` and `auth/session.ts`, `routes/hackatime.ts` and `hackatime/api.ts`, `routes/projects.ts` and `routes/collaborators.ts` as REFERENCE ONLY, and `routes/shop.ts` as IGNORE. `reference-comparison.md` (removed; see git history) marks the same files ADAPT. Resolution, dated 2026-10-20:

| Pixl file | Before here | In reference-audits.md (comparison section) | Resolved |
|---|---|---|---|
| `routes/auth.ts`, `auth/session.ts` | REFERENCE ONLY | ADAPT after security review | ADAPT allowed after security review. Not copyable verbatim: Pixl OAuth callbacks, its JWT/token contract and token-in-URL handoff |
| `routes/hackatime.ts`, `hackatime/api.ts` | REFERENCE ONLY | ADAPT | ADAPT allowed, as a narrow integration once scope, consent and eligible-time rules are approved (Plan 01, internal plan no longer in this repo). Not verbatim: Pixl OAuth app configuration and cutoff dates |
| `routes/projects.ts`, `routes/collaborators.ts` | REFERENCE ONLY | ADAPT | ADAPT allowed for allowlists, validation and collaborator patterns. Not verbatim: tier, payout and Pixels fields. The LOADOUT project and ship models stay LOADOUT's own |
| `routes/shop.ts` | IGNORE | ADAPT | ADAPT allowed for catalog and order-flow structure only. Not verbatim: Pixels per hour economics and Pixl regional pricing. LOADOUT uses global Ore (Plan 02, internal plan no longer in this repo) |

None of these files is copied in the first platform change; it has no server. When one is, it is logged in the port map.

### 4. Correction: `apps/dashboard` is a staff tool

Pixl's `apps/dashboard` is the internal moderation and operations dashboard (its README says so). The participant UI is `apps/web-shell` (`app/(shell)/`) and the static pages under `apps/game/web/`. The "Participant dashboard" and "Account/settings" rows of `reference-comparison.md` (removed; see git history) cite `apps/dashboard`; read them as the web-shell sources in the port map. The rows in this file that cite `apps/dashboard/app/review/**` and `lib/operationsReview.ts` are correct as staff references.

### 5. Stale statement in a canonical plan (not edited here)

The retired plan 17 (internal plan, removed 25 Oct 2026, no longer in this repo) said the YSWS Template and Stardance "have no identified reuse license in this checkout; do not copy their code or media". The plan's owner should add a pointer to item 1 above. This change does not edit canonical plans.

### 6. Preview milestone ships working features on sample data (2026-10-20)

- **Instruction.** The owner said on 2026-10-20: "remove all the not available yet and add real functions and placeholders so add all real functionality". The first commit (`8a3bb44`) had routed every tab to a "not available yet" page. Every one of the 22 internal tabs (Docs links out to the landing site) was a fully working feature that ran in the browser on clearly labelled sample data ("placeholders"). State was saved in `localStorage` (`apps/platform/lib/preview-store.ts`). There is no backend, no sign-in and no network call to LOADOUT.
- **What this overrides, for the preview milestone only.** The draft plan's rules "show only real records", "no fake balances", "no seeded sample data outside tests" and "do not ship placeholder pages", in `docs/superpowers/plans/2026-10-19-pixl-shell-platform.md` (removed; see git history) (Global constraints), the matching rule in the design spec (removed; see git history) (section 6 and the non-goal on fake balances), and the "unimplemented modules" rule in `plans/proposals/future-platform-ui.md` (internal proposal, no longer in this repo). Canonical plans 01, 02, 11, 15 and 22 (internal plans, no longer in this repo) are not changed and are not overridden. Where they settle a rule, the preview implements it as written. Where they leave a rule open, the preview uses a value labelled "Draft preview rule" and the value is listed in `platform-preview-open-questions.md` (removed; see git history).
- **Safeguards that stay in force.**
  - A `PreviewNote` on every page says what is sample and that changes are saved only in this browser.
  - A "Preview: sample data" chip is in the top rail, and the Ore chip shows a sample balance.
  - Sample items are labelled Sample. Invented rules are labelled "Draft preview rule".
  - Nothing is sent to LOADOUT. Platform pages are `noindex`.
  - `NavStatus` in `apps/platform/components/shell/nav-data.ts` was `"preview" | "live"`. Only Docs is `live`.
  - The shared Ore ledger (`lib/ore-ledger.ts`) and notification inbox (`lib/notifications.ts`) are append-only or shared, and account data can be exported or reset (Account > Data).
- **Not changed.** No eligibility, scoring, multiplier, Signal, Ore, shop, referral, privacy, event or fulfilment policy changes. Preview values are placeholders, not proposals.
- **Retire the override** per module, when its sample data and `localStorage` store are replaced by a real service passing the matching phase gate of the implementation plan (removed; see git history): identity and the database (Phases 0 and 2: Overview, Profile, Account, Notifications), projects and evidence (Phase 3), team review and award ledger (Phase 4: Reviews, the ship and Ore award steps), shop, wishlist and orders (Phase 5), and community, missions and progression (Phase 6, with Events in Phase 7). When a module is retired its seed data and preview tools are deleted, and the tab either reads real records or leaves the navigation. The checklist is in `docs/development/platform-preview.md` (removed; see git history).
- **Status.** Owner decision, recorded as stated. The scope post to `#loadout-development` has still not been sent. A maintainer must post it ([WORKFLOW.md](../development/WORKFLOW.md)).

| Source | Exact source path(s) | Decision | LOADOUT treatment |
|---|---|---|---|
| Pixl | package.json; turbo.json; apps/landing/package.json | ADAPT | Keep Bun/Turborepo and Next landing as the engineering starting point; audit unrelated apps separately. |
| Pixl | apps/landing/app/[lang]/page.tsx; apps/landing/app/_components/Hero.tsx; Menu.tsx; FAQ.tsx | ADAPT | Rebuild the public page with LOADOUT information architecture and visual system. |
| Pixl | apps/landing/app/[lang]/layout.tsx; apps/landing/app/_generated/config.ts; apps/landing/app/robots.ts; apps/landing/app/sitemap.ts | REIMPLEMENT | English LOADOUT root layout/config/metadata replace source locales and configuration. Local/preview is noindex with an empty sitemap; an owned HTTPS origin and explicit indexing permission are required for production indexing. |
| Pixl | apps/landing/next.config.ts; apps/landing/vercel.json; apps/landing/proxy.ts | IGNORE | The Next config has no Pixl rewrites. Stage A's temporary locale proxy was removed for the English Stage B root page. Pixl Vercel, game, cluster, web-shell, and play.pixl.rsvp routing remain excluded. |
| Pixl | apps/landing/app/api/rsvp/route.ts | IGNORE | No Pixl RSVP route is included; this is not a LOADOUT join flow. |
| Pixl | LICENSE | ADAPT | Preserve the full MIT license and Pixl copyright; state the source revision and transparent bootstrap attribution. |
| Pixl | .github/workflows/codeql.yml; .github/codeql/codeql-config.yml | ADAPT | Retain pinned CodeQL actions and relevant false-positive suppression; rename config and run on all permanent lanes. |
| Pixl | apps/server/src/routes/auth.ts; apps/server/src/auth/session.ts | REFERENCE ONLY | Reassess token/session security before a future LOADOUT auth slice. |
| Pixl | apps/server/src/routes/hackatime.ts; apps/server/src/hackatime/api.ts | REFERENCE ONLY | Reimplement a narrow integration only after scope, consent, and eligible-time rules are approved. |
| Pixl | apps/server/src/routes/projects.ts; apps/server/src/routes/collaborators.ts | REFERENCE ONLY | Use field allowlists and explicit validation as design patterns; LOADOUT project and ship models remain its own. |
| Pixl | apps/server/src/routes/journalsPublic.ts; apps/server/src/ysws/doubleDip.ts | ADAPT | Preserve privacy-conscious journal sharing and duplicate-time anti-abuse as patterns; reimplement against LOADOUT policy. |
| Pixl | apps/dashboard/app/review/**; apps/dashboard/app/_components/ReviewForm.tsx; ReviewPipelineSteps.tsx; ReviewTable.tsx | REFERENCE ONLY | Useful reviewer queue and second-pass UX, not LOADOUT’s scoring contract. |
| Pixl | apps/server/src/moderation.ts; apps/dashboard/lib/operationsReview.ts | REFERENCE ONLY | Review permissions, moderation, and audit operations need LOADOUT-specific roles and tests. |
| Pixl | apps/server/src/routes/shop.ts; apps/dashboard/lib/shopRegions.ts | IGNORE | Pixels/hour and Pixl regional shop policies do not become Ore/LOADOUT field pricing. |
| YSWS Template | SETUP.md; PROGRESS.md | REFERENCE ONLY | Use as operational context. Reuse permitted by owner-stated permission (2026-10-20, evidence pending); log any copied file in the port map. |
| YSWS Template | ysws.config.schema.json; ysws.config.example.json | REIMPLEMENT | Model only the public config fields LOADOUT actually owns; do not copy the schema. |
| YSWS Template | backend/src/auth/auth.service.ts; backend/src/auth/jwt-auth.guard.ts | REFERENCE ONLY | Security and HCA integration flow can inform later design; no code copied. |
| YSWS Template | backend/src/slack/slack.service.ts; backend/src/shop/shop.service.ts; backend/src/fraud-review/fraud-review.service.ts | REFERENCE ONLY | Operations patterns. Reuse permitted by owner-stated permission (2026-10-20, evidence pending); log any copied file in the port map. |
| YSWS Template | frontend/src/routes/+layout.svelte; frontend/src/routes/projects/+page.svelte; frontend/src/routes/shop/+page.svelte | IGNORE | Do not add SvelteKit or combine frontends. |
| Stardance | app/models/vote.rb; app/views/votes/_scorecard.html.erb; app/views/projects/_payout_review_modal.html.erb | DROPPED | Peer scoring was removed on 22 Oct 2026. The four LOADOUT dimensions guide the team's written reason and produce no score. |
| Stardance | app/models/vote/assignment.rb; app/models/vote/matchmaker.rb; test/models/vote_test.rb | DROPPED | Peer assignment and review debt were removed on 22 Oct 2026. The team decides each ship. |
| Stardance | app/models/post/ship_event/payouts.rb; test/models/post/ship_event_test.rb | DROPPED | No percentile curve or multiplier. Every approved hour earns a fixed 10 Ore (22 Oct 2026). |
| Stardance | app/models/post/ship_event.rb; app/views/projects/_ship_card.html.erb | ADAPT | Separate a provisional preview from a locked, versioned award state; reimplement independently of Rails. |
| Stardance | app/models/post/ship_event/payouts.rb; app/models/ledger_entry.rb; test/models/post/ship_event_test.rb | ADAPT | Use transactionality, idempotency, and ledger-backed finalization as invariants for a future LOADOUT award service. |
| Stardance | app/controllers/votes/flags_controller.rb; app/controllers/admin/vote_flags_controller.rb; app/models/vote/event.rb; test/controllers/vote_flags_controller_test.rb | DROPPED | No peer-review flags, pending holds, or penalties (removed 22 Oct 2026). LOADOUT has no appeals. |
| Stardance | app/jobs/vote/auto_discard_job.rb; test/jobs/vote/auto_discard_job_test.rb; Secrets::VoteAutoDiscarder | IGNORE until verified | The job delegates to a Secrets implementation absent from this checkout; detector quality and false-positive controls are unknown. |
| Stardance | app/controllers/admin/payout_reviews_controller.rb; app/policies/admin/payout_review_policy.rb; test/controllers/admin/payout_reviews_controller_test.rb; test/policies/admin/payout_review_policy_test.rb | ADAPT | Keep review/reporting interfaces read-only where possible and authorize admin overrides explicitly. |
| Stardance | app/models/post/ship_event/payouts.rb; app/models/vote.rb; test/models/vote_test.rb | DROPPED | Not implemented. Peer review was removed from the plans on 22 Oct 2026. Do not copy Stardance's Rails code. |
| Stardance | app/views/guides/topics/virality_bonus.md; app/models/project_mention.rb; app/controllers/projects/mentions_controller.rb; config/game_constants.yml | ADAPT | Superseded: Plan 02 §17 (internal plan, no longer in this repo) removed Signal on 14 Nov 2026, so the Signal terms below no longer apply. LOADOUT had adopted Good/Great external-traction tiers, Stardance's published thresholds, +50 Ore for Good, and a Great achievement; the 30× hourly cap went with the multiplier on 22 Oct 2026. Total Signal is capped at 5,000 Ore per project. Reimplement claims/review/rewards independently. Stardance's claim UI is feature-flagged and no complete reviewer-resolution/payout path was found in inspected source. |
| Stardance | Gemfile; config/application.rb; config/database.yml; config/puma.rb | IGNORE | Do not adopt Rails, its persistence stack, or its deployment architecture. |
| Stasis | lib/scramble.ts (`useScramble`); app/page.tsx (`ScrambleText`) | ADAPT (implemented) | `ScrambleHeadings.tsx`: dependency-free, section headings only, each letter keeps a box fixed to its real width, the heading's accessible name is the real text while it runs, and reduced motion leaves headings untouched. No GSAP. |
| Stasis | app/components/MagneticCorners.tsx | ADAPT (implemented) | `MagneticCorners.tsx` on the two hero buttons: CSS-variable corner brackets, no React re-render on pointer move, fine pointers only, reduced motion turns off the pull. No click-forwarding hitbox. |
| Stasis | app/components/HoverScramble.tsx | ADAPT (implemented) | `HoverScramble.tsx` on the existing hero facts line only: per-letter scramble with a one-letter ripple on hover; the real text stays in the page; reduced motion leaves it still. No Stasis banner text or event facts. |
| Stasis | app/components/Footer.tsx (wordmark reveal) | ADAPT (implemented) | `FooterWordmark.tsx`: our LOADOUT wordmark in our display font, faint base plus a pointer-lit copy. Their footer copy, links, credit line and wordmark artwork are not used. Their footer-height padding is not needed because our footer is in normal flow. |
| Stasis | app/components/ASCIIArt.tsx (cursor-reveal mechanism) | ADAPT (implemented, switched off) | `AsciiField.tsx` rebuilds the idea with CSS variables and our own sprite-derived art. All homepage uses were removed on 2026-10-11 at the owner's request; the component and art data stay in the repo. Their artwork is not used (row below). |
| Stasis | app/components/NoiseOverlay.tsx | ADAPT (idea only) | `app/_components/NoiseGrain.tsx` is a separate implementation of the same idea (a faint full-screen canvas of grey noise refreshed ten times a second); it rolls one noise tile and shifts it, so no Stasis code was taken. |
| Stasis | app/components/DottedLine.tsx | NOT ADOPTED | Our dashed dividers are our own CSS. Their dotted-line SVG assets are not used. |
| Stasis | app/components/PageBorder.tsx (frame lines, corner stars, corner readouts, Konami arrows) | NOT ADOPTED for now | Conflicts with the owner's removal of edge decorations from the homepage. The fake readouts ("STATUS: OPERATIONAL", IP/MAC) are never adopted. Revisit only on request. |
| Stasis | app/components/AsteroidCat.tsx; ImageCarousel.tsx; signup counter and bar in app/page.tsx; EventJsonLd.tsx; badge bracket panel in app/page.tsx | UNDECIDED | Blocked on: a license check of the `lots-o-nekos` package and our own sprite; approved prize or item data and images; a live count source (the app has no live services); approved event dates; a LOADOUT use for the panel. |
| Stasis | app/page.tsx copy and FAQ; lib/ascii-art.ts artwork; README.md; SPEC.md; public art, photos and logos | NOT ADOPTED | Copy, artwork, photos, logos, event dates, location, scale and operating claims are not copied, even under the reuse permission. |

## Owner decisions — 2026-11-15

- One track per project. It is picked at creation, can be changed while the project is a draft or in "needs changes", and locks on submit. All Track XP goes to that track; there is no percent split.
- Track fit is a needs-changes reason ("Does not fit the track"), not a new verdict.
- The rules were owned by internal plans 01 (section 4.7) and 02, which are no longer in this repo. The public summary is `plans/ROADMAP.md`.

## Owner decisions — 2026-12-06

### Hannes (pull request #189) and the Slack bot

- **Not merged.** Pull request #189 (author fazin-ahamed) proposed a bot named Hannes in `apps/hannes`. Part of it is derived from Pixl's `apps/pixorpheus`, which is AGPL-3.0 and excluded (see the Pixl line under the source versions above and item 1 of "Owner decisions — 2026-10-20"). The pull request is not merged and is to be closed with a pointer to the entry in [ATTRIBUTION.md](ATTRIBUTION.md) once the port below has merged.
- **First-stage port.** The first stage brought in the LOADOUT-original Docs retrieval, calculators, facts, tracks and advisor from Hannes, with credit to fazin-ahamed. See the decision below for what remains in the branch.
- **First-stage rebuild.** The output filter, safeguarding screen, escaping and model-call limits were rebuilt from behaviour specs. The existing desk already covered ticket intake, and the platform owned submit and review.
- **Evidence.** The [first-stage screen](ATTRIBUTION.md#the-hannes-pull-request-and-the-slack-bot-2026-12-06) is historical. The [second-stage screen](ATTRIBUTION.md#slack-bot-second-stage-2026-12-07) covers the finished branch.
- **Unchanged.** The bot is staging work. No eligibility, Ore, level, discount or prize policy changes; any value the bot states must come from the published docs, and provisional values carry that label.

## Owner decisions — 2026-12-07

The earlier port scope added behaviour from the reference bot and kept grounded Docs answers. The later decision below supersedes the earlier feature list and activation settings. The [attribution record](ATTRIBUTION.md#slack-bot-second-stage-2026-12-07) records the source boundary and similarity screen.

- **Built in the earlier staging snapshot.** The bot adds staff controls and audit, a coin flip, a private welcome, a ship log, community facts, consent-based memory, opt-out style training, private recaps, daily summaries, chat placeholders and reactions, calculations from published figures in chat, tighter limits on unprompted chat replies, quiet and review channels, and pixel avatars. The site queues approval notices, code-host notices, shop changes, ticket resolves, order alerts and channel invites through the outbox. The signed `POST /api/code-host` route receives GitHub events. Shop notices originate in the catalog seed. Fulfiller order-alert preferences are saved on the platform, and the platform has its own tables for bot facts, consent, memory, style and summaries.
- **Cut from the first stage.** The standalone commands `/loadout-calc`, `/loadout-advise`, `/loadout-sources`, `/loadout-gaps` and `/loadout-me`, and the Docs gap log. The surviving calculation path runs in chat and the platform still owns ship submission and review.
- **Left out by decision.** Web search is not built: the reference bot has it written but never calls it, and it would send people's questions to another outside service. Inferred personality traits stay out unless the owner asks for them. The bot omits joke, general-purpose fact, roast and slang dictionary commands and a public new-member digest. The shop's signed inbound webhook and other inbound bot relay routes were omitted. The platform delivers through the outbox. The 90-day order-alert count record and safeguarding screening of site direct-message text were omitted. Site messages go through Slack escaping, and the platform has a separately configured outbox DM rate limit. The admin-managed community-facts command is built.
- **Activation in the earlier staging snapshot.** Keep new behaviour off by default as staging work. Optional channel, chat and platform delivery features require configuration. The code has no independent off switch for `/loadout-coinflip`, `/loadout-helpstats`, `/loadout-fact`, staff audit writes or the outbox poller. The `orders`, `silenced channels` and memory-management DMs also have no independent switch. With chat enabled, the reply placeholder defaults on. Style training still requires an admin to start collection.
- **Settled later the same day, at the owner's request.** The safeguarding screen has a written private reply. Memory has its explanation text and stays off until it is settled how people under 16 may agree. The pixel avatar works only on the requester's own picture. The review-channel backfill covers everyone who has submitted a project. Naming the safeguarding leads is still the owner's step.
- **Earlier pull request.** Close [#189](https://github.com/jeremy341/loadout/pull/189) after this branch merges and point to the [attribution record](ATTRIBUTION.md#slack-bot-second-stage-2026-12-07). It was open and unmerged when checked on 2026-12-07.

## Slack bot scope decision — 7 December 2026

The owner decided to cut features the reference bot does not run. The cuts cover unprompted chat, delayed chat progress and chat reactions, the chat calculator, stored prompt background, general conversation in channels and DMs, thread mute controls, standalone and help desk Docs answers, active answer caching, personal-fact collection and learning, the silenced-channel readout, the fixed community outbox post, and the in-app reviewer resubmission alert and preference.

Staff tone training, community facts and historical memory viewing stay available with default-off settings. Safeguarding and escalation, help tickets and FAQ, model limits and output checks, the platform connection and privacy controls continue to run on their respective paths. Stored community facts, tone notes and personal memory no longer influence generated replies. Historical answer-cache and personal-memory rows remain subject to the existing retention sweeps. The bot no longer collects personal memory, so the memory explanation and the under-16 question in the earlier entry no longer apply.

## Slack bot: three features restored — 7 December 2026

Later the same day the owner decided to keep the features proposed in #189, switched off by default. This replaces the part of the scope decision above that cut them.

- **Restored.** Docs answers (`/loadout-ask` and new help desk questions, with the answer cache), the calculators (`/loadout-calc`) and the track advisor (`/loadout-advise`). The [attribution record](ATTRIBUTION.md#slack-bot-restored-features-2026-12-07) records where the code came from.
- **Off by default.** `DOCS_ANSWERS_ENABLED`, `CALCULATORS_ENABLED` and `TRACK_ADVISOR_ENABLED` are all `false` unless set. The commands are registered and listed in `/loadout-help` either way.
- **Data.** Turning on Docs answers sends questions to the model provider and caches some answers. The provider's data-handling position for 13 to 18 users is still open (the bot spec's section 17, an internal proposal no longer in this repo; the same question is open in `plans/ROADMAP.md`).
- **Still cut.** General conversation, unprompted replies, the chat calculator, personal-fact learning, the Docs gap log and `/loadout-sources`, `/loadout-gaps` and `/loadout-me`. Ship submission and review stay on the platform.
- **Policy.** No eligibility, Ore, level, discount or prize policy changes. Figures the bot states come from the published Docs.

## Slack bot safeguarding removal — 8 December 2026

The owner decided to remove the Slack bot's safeguarding screen completely, including lead alerts, private safeguarding replies, screening-only code, the `SAFEGUARD_LEAD_SLACK_IDS` requirement, and startup/configuration checks tied to it. The model gate no longer requires a safeguarding lead. Model features remain off by default. If any model feature is enabled for people aged 13–18, the owner accepts that the bot has no automated screening. This decision concerns the Slack bot and does not change LOADOUT's separate age, participant-support, or event-safety policies.

## Age eligibility rests on Hack Club Auth verification — 15 December 2026

The owner decided on 15 December 2026 that eligibility for the 13–18 age limit rests on the Hack Club Auth `verification_status` alone. LOADOUT does not request a birthday: the sign-in asks for `openid profile slack_id verification_status` only, and eligibility is decided from the verified state (`apps/landing/lib/platform/hca.ts`, `apps/landing/lib/platform/eligibility.ts`). This does not change the 13–18 policy itself, only how it is checked. Any wording that says LOADOUT asks for or checks a birthday is out of date.

## Owner decisions — 14 December 2026

These were recorded in the cleanup brief of 14 December 2026 (internal brief, no longer in this repo). They are stated here as decided. Code and public copy must match them.

- **A ban freezes Ore.** A banned person keeps their Ore but cannot spend it. Pending Ore is held: it is not released, not confirmed and not taken back while the ban is on. Lifting the ban unfreezes it. A banned teammate's share is frozen with them, so the whole team's approval waits. For a banned project, pending Ore is held for every teammate and its hours stop counting. Public text says "frozen", not "taken back". Code: `refuseIfFrozen` in `apps/landing/lib/platform/review-actions.ts`.
- **Repeat ships need at least 5 approved hours.** An update to an approved project must add 5 new approved hours. Code: `UPDATE_MIN_MINUTES` (300) in `apps/landing/lib/platform/review-rules.ts`. The first ship has its own rule in the same code.
- **Hackatime is not live yet, but it is needed.** The participant link stays off until its OAuth contract is confirmed (`HACKATIME_LINK_ENABLED`). The code stays. Account erasure deletes stored Hackatime tokens and, when `HACKATIME_OAUTH_REVOKE_URL` is set, revokes the grant upstream. Do not describe the link as live.
- **The staff password gate is temporary.** `LOADOUT_PLATFORM_PASSWORD` and the admission flag (`LOADOUT_ADMISSION_REQUIRED`) are stopgaps and will change. Do not describe them as the permanent design.
- **The research bonus is planned.** Superseded on 25 December 2026: see Research Mode below.
- **Research Mode is an experimental future idea** (25 December 2026). It is removed from the platform, the reviewer desk, the bot and the public Docs apart from one page that says so. The `researchMode` database column stays, unused, so earlier answers are not lost.
- **Account erasure waits 14 days.** The default is `ERASURE_DELAY_DAYS` (14) in `apps/landing/lib/platform/privacy.ts`. Production may set `LOADOUT_ERASURE_GRACE_DAYS`. The erasure job completes deletions only when `LOADOUT_ERASURE_JOB_ENABLED` is exactly `1`. Accounting rows (ledger, orders, requisitions and fulfiller rows) are kept, with identifying fields cleared.

## Owner decisions — recorded 15 December 2026

The docs refresh brief of 15 December 2026 (internal brief, no longer in this repo) records these. The decision dates are not written in the brief.

- **Toolbelt rewards are planned, not live.** The public Toolbelt page (`content/docs/toolbelt.md`) must match the code.
- **Staff settings are not stored yet.** In production the save is refused, and the settings page says "Not stored yet". Code: `apps/landing/app/(reviewer)/reviewer/settings/SettingsClient.tsx`.
- **The `shop-ordering` flag controls ordering.** Ordering stays closed until the owner switches the flag on. Code: `apps/landing/lib/platform/shop-ordering.ts`.

## Slack bot: Pixorpheus parity — requested 21 December 2026

Kernel asked on 21 December 2026 for the bot's backend to match Pixl's bot (Pixorpheus) one to one, apart from the models, because LOADOUT will run on nearly the same infrastructure as Pixl, and for the earlier cuts to come back with it. This entry records the request in the pull request that builds it. It takes effect as a decision when that pull request is merged.

- **Hosting.** The bot connects out to Slack over Socket Mode (`SLACK_APP_TOKEN`), so it needs no public address, no signing secret and no request URLs. It keeps `GET /health` for the host's probes. It is meant to run as one process on a Kubernetes cluster, as Pixl's does; no deployment or image is added here.
- **Data.** The bot reads and writes its own tables in the shared Postgres database (`DATABASE_URL`), in place of the site's internal routes: tickets and their messages, helpers, jobs, the answer cache, community facts, memory and consent, tone notes and opt-outs, summaries and its audit lines. The site's Prisma migrations still own the schema. The platform's own views (levels, hours, Ore, ships, the outbox and the fulfiller alert setting) stay behind the site's routes and the service key. Admin-only writes are checked against the bot's `ADMIN_SLACK_IDS`.
- **Conversation.** The bot replies when it is named or @-mentioned and to direct messages, and joins conversations uninvited now and then (a model decides there is a good opening, then it acts on 45% of them, at most once per channel every 10 minutes). It learns harmless facts about people's interests and uses the speaker's own facts, the community facts and the tone notes in its replies. `<NAME>STOP` and `<NAME>START` mute and unmute it in a thread.
- **Defaults.** Every feature is on by default: conversation, joining in, learning, Docs answers, calculators, the track advisor, community facts, memory viewing and the welcome (once its channel is set). Recaps and `compact` work in every channel the bot is in when no list is set.
- **Models.** The bot keeps its current model and provider for every lane. It has no web search.
- **Reverses.** The 7 December scope decision's cuts of unprompted chat, general conversation in channels and DMs, thread mute controls and personal-fact collection and learning, and its statement that stored community facts, tone notes and personal memory no longer influence replies. The 7 December activation rule that new behaviour stays off by default, and the off-by-default setting of the three restored features. The earlier rule that memory stays off until it is settled how people under 16 may agree, and the platform's refusal of new memory opt-ins: learning is now on for everyone who has not sent `memory off`.
- **Unchanged.** The 8 December removal of the safeguarding screen stands, so conversation with 13 to 18 year olds now runs with the output filter and the persona's rules but no automated safeguarding screening. Inferred personality traits are not stored. The joke, fact, roast and slang commands and the public new-member digest stay out. No Pixorpheus code was copied; see [ATTRIBUTION.md](ATTRIBUTION.md#slack-bot-pixorpheus-parity-2026-12-21).
- **Open for the owner.** Whether learning facts about 13 to 18 year olds should be on for everyone or only for people who opt in, and how people under 16 agree to it. The model provider's data-handling position for 13 to 18 users, which now covers open conversation. The account data export still reports memory as off for a person with no consent row, while the bot treats that as on.

## Slack bot: remaining Pixorpheus features — requested 22 December 2026

Kernel asked on 22 December 2026 for the rest of the features Pixl's bot (Pixorpheus) has and the bot lacks. Comparing Pixorpheus's README with the bot on `main` left three to build, and this entry takes effect as a decision when the pull request that builds them is merged.

- **Built.** A help desk question the Docs do not cover links the Slack thread of a similar solved question in the help channel. A conversation reply may react with one standard Slack emoji from a fixed list, or react without writing. `/loadout-funfact` gives one model-written fact privately, through the output filter.
- **Left for the owner.** These change how the bot treats 13 to 18 year olds, send data to another service, or have no LOADOUT equivalent, so they are not built until the owner asks: the joke command (an outside joke service), the roast command, the slang dictionary, inferred personality traits, web search, the public new-member welcome that names the person and pings staff, Pixl's custom emoji list, and looking up another person's ship or avatar. The 7 December cuts of the joke, roast and slang commands, personality traits and the public welcome stand.
- **Unchanged.** No Pixorpheus code was copied; see [ATTRIBUTION.md](ATTRIBUTION.md#slack-bot-remaining-pixorpheus-features-2026-12-22).

## Slack bot: the rest of Pixorpheus's features — decided 22 December 2026

Kernel asked on 22 December 2026 for the features left out on the same day to be built too, apart from Pixl's custom emoji. This entry takes effect as a decision when the pull request that builds them is merged.

- **Built.** `/loadout-joke` (safe jokes from JokeAPI), `/loadout-roast [@member]` (a friendly model-written roast with a Remove button), `/loadout-urban <word>` (an Urban Dictionary meaning, cleaned up by the model and shown privately), communication-style notes about the people the bot talks with (one to three words from a fixed list, kept with their facts), web search in direct-message replies when `BRAVE_SEARCH_KEY` is set, a public welcome by mention in the welcome channel with an optional staff ping in its thread (in place of the welcome DM), and `/loadout-lastship` and `/loadout-pixelavatar` for a mentioned member.
- **Reverses.** The 7 December cuts of the joke, roast and slang commands, inferred personality traits and the public new-member welcome, and the statements that web search is not built and that personality traits stay out unless the owner asks. The rule that the avatar and last-ship commands work only on the requester's own account.
- **Left out.** Pixl's custom workspace emoji, as Kernel asked.
- **For the owner.** These features now apply to 13 to 18 year olds: roasts can name another member in public, style notes are stored about them unless they send `memory off`, slang meanings come from a user-written dictionary, and web search queries leave for Brave Search. The safeguards are listed in the bot README; whether they are enough is the owner's call. No Pixorpheus code was copied; see [ATTRIBUTION.md](ATTRIBUTION.md#slack-bot-rest-of-pixorpheus-features-2026-12-22).

## Owner decision — 25 December 2026: a demo is required to ship

A project needs a public `https` demo address to be submitted, as in Pixl (`demo_required` in `apps/server/src/routes/projects.ts`). The ship gate (`ship-gate.ts`) blocks with `demo_required` when there is none and `demo_invalid` when the address is bad. Creating and saving a project still work without one. It applies to every track, Hardware included.

## Owner decision — 25 December 2026: ship requirements match Pixl

A submission also needs what Pixl's ship route needs: a project image, 1 hour of Hackatime for software (none for Hardware), and a mailing address from Hack Club Auth. Each blocks only when the builder can clear it, and otherwise shows as waiting: the image while uploads are off or the project is locked; the hour without a healthy Hackatime link and a mapped project; the address while the `address` scope is off. The account stores only a yes or no for the address. Unlike Pixl, a postcode is not required for an address to count, and journal hours never stand in for Hackatime time. Journal entries stay optional.

## Open owner questions

These are not decided. Do not answer them in public copy. Each one needs an owner decision.

- **Reviewer pay.** The code and the reviewer notes disagree about whether reviewers are paid in Ore. The amounts are not recorded in this repository. [owner: confirm]
- **Reviewer queue.** Should `GET /api/review/queue` be public? The route exists in `apps/landing/app/api/review/queue/route.ts`. [owner: confirm]
- **Closed Era totals.** Where should closed Era totals be stored? [owner: confirm]
- **Era Points scope.** Do Era Points count only the Era project, or all approved projects? [owner: confirm]
- **Order-state canon.** Which order states are the canonical set? The schema and the plans differ. [owner: confirm]
- **Licences.** Still open: the Phantom Sans WOFF2 files, the four reference repositories (the written grants are not attached), product photos, the Bolt SVG's origin, and the owner-supplied design reference PNGs. See [ATTRIBUTION.md](ATTRIBUTION.md).
- **Usage Milestones.** No code implements them. Are they still planned? [owner: confirm]
- **Publication of `plans/` and internal notes.** The repository is public, so tracked `plans/` files are world-readable. The workspace rule says plans are not for the public repo. [owner: confirm] Update 15 Dec 2026: the full plans were moved out of this repository; only `plans/ROADMAP.md` is tracked.
- **Root `AGENTS.md`, four lines.** The workspace rule and these lines disagree, or the line cannot be checked from the repository. The rule text is unchanged here.
  - Line 8 asks agents to post the task scope to `#loadout-development`. The workspace rule says do not post to Slack unless asked.
  - Line 10 bans any mention of an AI tool in commits, branch names and PR text. The workspace rule lets a PR description end with a tool line.
  - Line 11 names a model setting for agents. The repository cannot confirm it. [owner: confirm]
  - Line 27 says reuse of all four references is permitted. `references/README.md` says the YSWS Template and Stardance have no reuse licence identified. See item 1 under "Owner decisions — 2026-10-20".

- **Sensitive records in git history.** The partner handoff, privacy draft, partner profiles and port audit were removed from tracking on 15 Dec 2026, with copies kept in the internal folder. The finished restructure manifest was removed on the same date. The earlier commits still hold them, and the repository is public. Decide whether to rewrite history, rotate anything the files named, or accept the exposure. Nothing has been rewritten. [owner: confirm]
- **Vercel Node version.** The Node.js version is a Vercel project setting and is not in the repository. [owner: confirm] (`OPERATIONS.md`)
- **Release archive dependencies.** The Nest archive ships the full `node_modules`, including development dependencies. Should it ship production dependencies only? [owner: confirm] (`OPERATIONS.md`)
- **PixelifySans font.** The file on disk does not match the checksum recorded in `design/asset-catalog.md`. Which upstream revision is correct? [owner: confirm]
- **Design reference images.** Keep or remove the 2026-10-05 and 2026-10-06 images under `design/references/`? [owner: confirm]
- **Erasure inventory location.** `development/erasure-inventory.md` is cited by a code comment and a migration, so it stays in place. Moving it needs a code change. [owner: confirm]

## Stardance behavior and test evidence

- A countable Vote has four 1–9 values: originality, technicality, usability, and storytelling. Vote validation requires a reason of at least ten words, rejects self-votes, and enforces one voter per ship event. See app/models/vote.rb and test/models/vote_test.rb.
- Assignment is a separate model and matchmaker. Twelve countable votes are required to leave the pool and enter payout review; the first twelve ordered by creation time and ID are snapshotted. A skipped assignment can be replaced. The matchmaker excludes the voter’s own projects, previous votes/assignments, skipped projects, and reported projects. It favors old and near-threshold ships, gates assigned ship hours at up to three times a reviewer’s approved hours until they have 50 hours, and can sample up to 50 paid ships for a reviewer with negative vote balance. No dedicated matchmaker test file was found. See app/models/post/ship_event.rb, app/models/vote/assignment.rb, and app/models/vote/matchmaker.rb.
- Reviewer-quality signals include assignment view counts/timestamps, time-to-vote, and whether the reviewer opened the demo and repository. Vote reasons are stored and embedded for later analysis. Votes are unique per voter/ship, self-votes are rejected, and a countable vote needs four integer scores from 1–9 plus a reason of at least ten words. See app/models/vote.rb, app/models/vote/assignment.rb, app/models/vote/event.rb, and app/jobs/vote/cache_reason_embedding_job.rb.
- Each dimension uses the median of the selected votes. The overall score is the mean of available dimension medians. Percentiles use midrank: (count below + half the count equal) / population * 100, rounded to two decimals; an all-tied population gets 50. This is not explicit outlier removal. See app/models/post/ship_event/payouts.rb.
- The peer payout curve clamps percentile to 0–100, converts it to a curve with exponent 1.745427173 between configured low/high dollars per hour, multiplies by tickets_per_dollar (5.0 in config/game_constants.yml), then rounds the multiplier to six decimals. Base payout rounds hours × multiplier; a blessed verdict adds 20%, a cursed verdict halves it, and neutral leaves it unchanged. Hardware is a separate flat 5 Stardust/hour path or reviewer override. These formulas and currencies are not LOADOUT policy.
- Before lock, payout_preview reports an estimate, vote count, open-review state, deadline, pending flags, and blockers; changes to votes, time, score population, or verdict can change that estimate. At lock, the selected vote IDs, score, percentile, hours, multiplier, curve version, and blessing are stored. The 24-hour review period follows; final payout remains unset until the window expires or is accepted early. See app/models/post/ship_event/payouts.rb and app/models/post/ship_event.rb.
- A pending vote flag blocks issue. Accepted flags discard the rating, record an event, clear the snapshot, and reopen voting. Rejected flags record an event, charge the flagger 5 Stardust, and force issue. Project members and admins can flag a counted rating during the review window; admin resolution is separately authorized. No generalized post-payout appeal path was found in the audited routes. See app/controllers/votes/flags_controller.rb, app/controllers/admin/vote_flags_controller.rb, app/controllers/admin/vote_flags/approvals_controller.rb, app/controllers/admin/vote_flags/rejections_controller.rb, and test/controllers/vote_flags_controller_test.rb.
- The final issue runs under a lock/transaction, writes payout and a ledger row together, and is idempotent. The admin payout review list/detail itself is read-only. See app/models/ledger_entry.rb, app/controllers/admin/payout_reviews_controller.rb, app/policies/admin/payout_review_policy.rb, app/views/admin/payout_reviews/, and the controller/policy tests.
- Median aggregation limits one rating’s influence but is not explicit outlier rejection. No generalized post-payout appeal route was found in the audited paths. Auto-discard behavior cannot be verified because Secrets::VoteAutoDiscarder is absent.
- Relevant behavior tests: test/models/vote_test.rb; test/models/post/ship_event_test.rb; test/controllers/vote_flags_controller_test.rb; test/jobs/vote/auto_discard_job_test.rb; test/controllers/admin/payout_reviews_controller_test.rb; test/policies/admin/payout_review_policy_test.rb. They cover self-vote/duplicate/score validation, median/percentile and curve bounds, count threshold, vote-deficit hold, lock and immutability, idempotency, accepted/rejected flags, auto-discard delegation, and admin/NDA-helper access.
- The core records are Vote (unique user/ship index and score/reason/telemetry columns), Vote::Assignment (unique user/ship and assignment state), Vote::Event (flag/discard events), Post::ShipEvent (vote-ID array and versioned score/payout snapshot fields), and LedgerEntry. Their associations and constraints are in app/models/vote.rb, app/models/vote/assignment.rb, app/models/vote/event.rb, app/models/post/ship_event.rb, app/models/ledger_entry.rb, and db/schema.rb.

## Product boundary

LOADOUT uses its four categories as descriptive dimensions, not scores. Peer review, the percentile payout, and the flag window were removed on 22 Oct 2026. Stardance informs mechanics only; its currency, category names, Hardware exception, and source code are not adopted.
