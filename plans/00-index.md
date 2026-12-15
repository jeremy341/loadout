# LOADOUT canonical plan index

**Status:** Current navigation and ownership map for LOADOUT product policy, public wording, and proposals. This index and the numbered plans are internal. `content/docs/` owns the participant-facing explanations.

**Location, 15 Dec 2026:** the plans were moved out of the public repository into the internal workspace (`internal/plans/`, not in git). The public status page is `plans/ROADMAP.md` in the repository. Links between the files below work inside this folder.

## Authority

| Topic | Canonical owner | Boundary |
| --- | --- | --- |
| Product identity, eligibility, tracks, quality dimensions | [01 Product and program](01-product-and-program.md) | Policy source; public copy must not create new eligibility or scoring rules. |
| Ore, Track XP, levels, pricing and prizes | [02 Economy and rewards](02-economy-and-rewards.md) | Exact rates, prices and thresholds remain unpublished unless approved. |
| Launch and operating gates | [05 Launch and operations](05-launch-and-operations.md) | Planning controls; not a live order or fulfillment system. |
| Public homepage | [06 Public homepage](06-public-homepage.md) | Current public-site wording, structure and approved scope. |
| Community Eras | [11 Eras and community progression](11-eras-and-community-progression.md) | Shared community progression; separate from personal XP and Ore. |
| LOADOUT IRL concept | [15 LOADOUT IRL Düsseldorf](15-loadout-irl-ruhr.md) | Parked: we have decided not to make it happen for now; the plan is kept if we revisit it. |
| Locked visual system | [Design system](../docs/design/system/design-system.md) | Visual authority; design briefs do not override later owner decisions. |
| Contribution and release workflow | [Contributor workflow](../docs/development/WORKFLOW.md) | Repository process; it is not participant-facing program content. |
| Slack bot behaviour | [Slack bot spec](proposals/slack-bot-spec.md) | Proposal and staging implementation record; owns no program policy and claims no live service. |

## Current public page

Plan 06 owns the homepage sequence and the approved public explanations. The page gives a quick program overview and preserves the four tracks, Research Mode as a modifier, the existing build/review flow, progression and prizes, Requisitions, Custom Orders, Community Eras, FAQ, and organizer context. Owner-approved draft or working prices and thresholds may appear when clearly labelled provisional; unresolved values must not be presented as final. Dates, registration, live stock, ordering availability and fulfillment claims require confirmation.

Internal and public age wording is 13–18. Hack Club teen verification is required; the account integration and operating approval remain open. Public Docs are edited in a separate copy PR from the internal policy/source update.

## Plan map

- `01-product-and-program.md` — product and program policy.
- `02-economy-and-rewards.md` — personal progress, Ore, pricing and prizes.
- `05-launch-and-operations.md` — launch readiness and operational planning.
- `06-public-homepage.md` — approved public homepage.
- `11-eras-and-community-progression.md` — Era policy.
- `15-loadout-irl-ruhr.md` — parked IRL concept, kept in case we revisit it.

## Future proposals

- [`proposals/shop-hacker-items.md`](proposals/shop-hacker-items.md) records the shop items, laptop pricing and sources approved on 25 Nov 2026.
- [`proposals/future-platform-ui.md`](proposals/future-platform-ui.md) records the owner-approved future participant-platform feature set and the excluded/open ideas. Production implementation and service design are not approved or built. Participant and reviewer code exists as staging work; the public product remains the homepage and program-draft Docs.
- [`proposals/participant-platform-milestones.md`](proposals/participant-platform-milestones.md) orders that approved scope into gated milestones M0–M5, records the gates (teen verification, production data store and auth, peer-review removal, UI briefs, per-service privacy reviews), and lists the admin surfaces kept, dropped and deferred. Planning only for a production rollout; staging code does not complete these milestones or establish a live service.
- [`proposals/platform-parity-pixl.md`](proposals/platform-parity-pixl.md) records the owner decisions of 22 Nov 2026 on fulfilment, the review pipeline, permissions and money, all taken "same as Pixl", the gaps found by three read-only mappings, and the proposed five-step work order from that snapshot. Some mapped behavior now exists as staging code; full production parity is not verified.
- [`proposals/toolbelt.md`](proposals/toolbelt.md) records the current Toolbelt decisions of 14 Nov 2026: equipping rewards, the maker bonus and its season cap, and the significant-use gate. Ore values remain for Plan 02 to confirm.
- [`proposals/rewards-and-recognition.md`](proposals/rewards-and-recognition.md) records the Flagship award and the General Requisition that only a Flagship can issue. Toolbelt rules are in `toolbelt.md`. No General Requisition is issued yet.
- [`proposals/platform-roadmap.md`](proposals/platform-roadmap.md) is the working roadmap for the participant platform (15 Nov 2026). It orders the staging work and the open decisions; it does not change any policy owner.

## Removed on 25 Oct 2026

Plan 22 (peer review and ship multipliers, removed 25 Oct 2026 because peer review no longer exists), plans 08 (YSWS ecosystem research), 17 (homepage visual clarity proposal), 19 (credibility, prizes, economy and cursor), 20 (pull interactions), 21 (credibility follow-through) and 23 (less vibed, pass two), and the economy calibration worksheet were removed as superseded. Their text is in git history.

## Removed on 13 Dec 2026

`proposals/field-use.md`, an earlier Toolbelt draft whose rules are superseded by [`proposals/toolbelt.md`](proposals/toolbelt.md), and `master-plan-history.md`, the short history of the retired master plan, were removed in the docs cleanup. Their text is in git history.

## Historical consolidation

Plans 03, 04, 07, 09, 10, 12, 13, 14, 16, and completed Plan 18 were reconciled into the design system, Plans 01/02/06/11, and focused source-audit/development records. Plan 03's distinct future product UI ideas remain in the unapproved proposal above. The retired plans are not executable tasks. The old plan README and bootstrap prompts were merged into this index, current owners, and source-audit records, then retired. Git history remains the record of their original text.

## Moved out of the repository (15 Dec 2026)

The repository `jeremy341/loadout` is public. On 15 Dec 2026 every file in `plans/` moved here, because several plans hold sponsor, budget, staff-pay and procurement detail. The public status page is `plans/ROADMAP.md`. Git history still holds the original text in the repository; scrubbing that history is a separate owner decision.

`internal/plans/` is canonical. The parent workspace snapshot, if present, is a one-time review copy and does not synchronize automatically.
