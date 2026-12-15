# Product context

<!-- impeccable:product-schema 1 -->

## Platform and audience

LOADOUT is a technical-builder YSWS for high-school students aged 13 to 18. Eligibility for that age range rests on the Hack Club Auth `verification_status` alone; LOADOUT does not ask for a birthday. Operational approval remains to be confirmed. The homepage and public Docs use the 13–18 age policy. Prize-delivery regions and operating dates remain open.

## Purpose and positioning

LOADOUT focuses on technical work that expands capability for the builder or other builders. Its four tracks are Tools, Systems, Compute, and Hardware. Research Mode is a project modifier, not a fifth track. Each project has exactly one track. It is chosen at creation, locks on submit, and opens again while a ship is in needs-changes. All of the project's Track XP goes to that track. The intended progression connects shipped work to a Digital Loadout and planned rewards to a Physical Loadout.

The four quality dimensions are Originality, Technical Depth, Execution, and Documentation; the team uses them to guide its accept-or-reject reason, with no score. Ore is global spendable currency; Track XP records non-spendable progress by track. Every approved hour earns 10 Ore, with no multiplier. Each track has 20 lifetime levels. LV.20 takes about 275 approved hours in one track (provisional; LV.15 is about 178 hours). The permanent track discount rises to 20% at LV.20 (provisional). Each track has six Field Requisitions, earned at LV.5, LV.8, LV.11, LV.15, LV.18 and LV.20. Each gives one use of 10% off a matching prize's base price, for prizes from 400 Ore, on top of the level discount. Combined savings are capped at 40% of the base price with a General Requisition, and at 30% with only a Field Requisition. General Requisitions are not built yet. Plan 02 owns the full status matrix. Exact XP equations, intermediate curves, referral rewards, General Requisition triggers, Era bonus stacking, and Custom Order values remain open.

## Current product boundary

`apps/landing` holds the public explanation of a program draft, and a staging participant dashboard (`/dashboard`) and staff reviewer desk (`/reviewer`). The Slack bot in `apps/bot` is staging work as well. None of these is a live service: there are no live accounts, submissions, reviews, economy, orders, fulfillment or event services. See [staging posture](docs/development/staging-posture.md). The selected future platform direction includes public open-source project pages and journals; Hackatime for software (not live yet), Lapse for Hardware, eight-hour journal updates; guided missions, Seasons, quests, achievements, streaks, leaderboards, Community Eras and rewards; friends, follows, likes, post notifications, comments, project discovery, a public idea board, upvotes and collectibles; event RSVPs and certificates; and a shop wishlist. Referrals, General Requisitions, Toolbelt rewards and a one-time achievement for the first meaningful external contribution are planned, not built. The research bonus is planned too, with no numbers and no promise of bonus Track XP yet. Usage Milestones are not built [owner: confirm they are still planned]. Open thresholds and reward triggers are in Plan 02 and the future-platform proposal. LOADOUT IRL is future work. The external RSVP destination expresses interest and does not establish enrollment or program acceptance.

Owner-approved draft prices and discounts may be shown only when clearly labelled provisional; unresolved values cannot be presented as final. Program acceptance, live eligibility, dates, sponsors, participation counts, stock, ordering, fulfillment, service availability and join/login destinations require confirmed evidence.

## Canonical sources

- [Plan index](plans/00-index.md) maps product and program policy owners.
- [Plan 01](plans/01-product-and-program.md) owns product/program policy.
- [Plan 02](plans/02-economy-and-rewards.md) owns Ore, Track XP, progression, prices, prizes, Requisitions, and Custom Orders.
- [Plan 11](plans/11-eras-and-community-progression.md) owns shared Era policy.
- [Plan 15](plans/15-loadout-irl-ruhr.md) owns the future IRL concept.
- [Plan 06](plans/06-public-homepage.md) owns homepage scope and copy.
- [Public content authoring](docs/development/content-authoring.md) defines the public publishing gate.

Do not treat screenshots or upstream reference sites as LOADOUT product facts. Exact source pins and reuse limits are in [the source audit](docs/source-audit/reference-audits.md#source-bases-and-versions).
