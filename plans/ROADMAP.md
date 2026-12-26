# LOADOUT roadmap

**Checked against the code on 15 Dec 2026.** This page is the public summary of what LOADOUT is, how its main rules work, and what is built, planned or still open. The working plans are not published in this repository. Participant-facing explanations live in `content/docs/`.

## Status

LOADOUT is in staging. The public homepage and the public Docs are the only public surfaces. The participant platform, the team's review desk and the Slack bot are built as staging work. They make no claim of a live service. The owner decides when staging stops. See [staging posture](../docs/development/staging-posture.md).

Where a value is an owner-approved working value, the public copy labels it provisional.

## What LOADOUT is

LOADOUT is a ship-it program for high-school students aged 13 to 18. Builders make open-source projects in four tracks: **Tools**, **Systems**, **Compute** and **Hardware**. Approved work earns Ore, which buys from a shop, and Track XP, which shows progress.

- Every accepted project must be open source.
- Software projects use Hackatime for time tracking. Hardware projects use Lapse recordings and a bill of materials.
- Tracked Hackatime time counts toward a ship's hours, and journal entries add the time it can't see. Hardware adds only tracked time beyond the journals. The first day that counts is still to be confirmed (`LOADOUT_HACKATIME_START`).
- The project journal is optional, as Pixl's is: entries are devlogs that can log hours, and a builder can ship with none.
- Eligibility rests on a verified Hack Club Auth sign-in. LOADOUT does not ask for a birthday.

## How a ship works

1. Build the project and, if you want, write journal entries. An entry's title and hours are optional; it can log 0 to 100 hours. An entry that logs time needs 100 characters of text per hour, and at least 100 (`journal.ts`).
2. Submit when the ship gate passes. The gate checks the public source address, a public demo address, a README of at least 100 words (`readme.ts`), and a recording for hardware, which is linked on a journal entry. It also needs a project image once uploads are on, 1 hour of Hackatime on a software ship, and a mailing address on Hack Club Auth. Each of these waits, without blocking, when LOADOUT cannot check it (`ship-gate.ts`).
3. The team reviews the ship and accepts or rejects it, with a short written reason. The reviewer credits one total for the ship. A journal entry counts in full unless the reviewer lowers it (`review-rules.ts`). The four quality dimensions (Originality, Technical Depth, Execution, Documentation) guide that reason. They produce no score.
4. Approved hours earn Ore and Track XP. Ore is shown as pending until the final decision confirms it.
5. A repeat ship needs at least **5 new approved hours**. A resubmit after "needs changes" has no hour minimum (`review-rules.ts`).

## Ore, Track XP and levels

- Every approved hour earns **10 Ore**. Hours count to a tenth of an hour, and the Ore rounds up to a whole Ore (`ledger.ts`).
- Every approved hour also earns **10 Track XP** on the project's one track. XP is not spendable (`review.ts`).
- Levels run from **LV.1 to LV.20**. LV.20 is 275 approved hours. Levels are gated by approved hours, so XP does not set the pace.
- Ore is global and spendable. Spending Ore does not remove XP or levels.

## The shop and Requisitions

- Ore prices are the same in every region. Availability and delivery can vary. A personal wishlist reserves no stock and locks no price.
- Ordering is off until the owner turns shop ordering on (the `shop-ordering` flag).
- The track discount rises with approved hours: 15% at LV.15 and 20% at LV.20. The curve between those levels is still open.
- A **Field Requisition** is a 10% ticket. Builders earn one at LV.5, LV.8, LV.11, LV.15, LV.18 and LV.20, in each track. It needs a matching track and an item of at least 400 Ore.
- With a track discount and one Field Requisition, the most a builder can save is 30%. A General Requisition is planned. It would add one more 10% ticket and raise the cap to 40%.
- Apple laptops and Mac desktops are priced higher in Ore, by a fixed factor (`APPLE_PRICE_FACTOR` in `shop.ts`).

## Community Eras

- Each approved project adds **one Era Point per approved hour** to a shared total for the current Era (`era-points.ts`).
- Each Era has one target. When the total reaches it, the Era is ready to advance. The owner advances it. There is no minimum number of days.
- Points do not carry into the next Era. A finished Era's total is not stored yet.
- Era themes and targets are not published yet.

## Bans, erasure and privacy

- **A ban freezes Ore; it never takes Ore back.** A banned person keeps their Ore but cannot spend it. Pending Ore is held, not confirmed and not reversed, until the ban is lifted. A banned teammate's share waits with the team's approval. A banned project's pending Ore is held, and its approved hours stop counting.
- **Account erasure** waits 14 days after a request. The records needed for accounting, moderation and audit are kept, with identifying fields cleared (`privacy.ts`). The completion job runs only when the owner enables it.
- The leaderboard and public stats are off until a builder turns them on.

## Live, staged and planned

| Area | Status |
| --- | --- |
| Public homepage and Docs (`content/docs/`) | Public. Working values are marked provisional. |
| Sign-in with Hack Club Auth and eligibility check | Built. Live use is an owner decision. |
| Projects, journals and the ship gate | Built. Staging. |
| Team review desk | Built. Staging. |
| Ore, Track XP and levels | Built. Staging. Rates are fixed in the code. |
| Shop and wishlist | Built. Ordering is off until the owner turns it on. |
| Field Requisitions | Built. Staging. |
| Custom Orders | Built. Staging. Tiers, limits, quote validity and cancellation terms are open. |
| Toolbelt: equip up to two tools after 25 approved hours | Built. Staging. |
| Toolbelt rewards | Planned. No payout yet. |
| Community Eras and Era Points | Built. Staging. Each Era's target is set by configuration. |
| Era +10% Ore bonus for Era projects | Planned. Not paid yet. |
| Expeditions (guided missions) | Built. Staging. |
| Research Mode | Experimental future idea. Not built. |
| General Requisitions and Flagships | Planned. Only the reviewer's Flagship mark exists; an approved one is what lets a builder request a Custom Order (provisional). |
| Referrals | Planned. Reward values are open. Referral links open with the platform release. |
| Hackatime account link | Built behind a switch. Its OAuth is not live, so Hackatime hours show as waiting. |
| Lapse recording check for hardware | Built. Staging. |
| Account erasure | Built. Runs only when enabled. |
| Staff settings | Not stored yet. |
| Limited drops, challenges with outside partners | Ideas only. Not confirmed. |
| Free directory of tools and services | Planned for later, for confirmed services only. |
| Shared platform password in front of the staging app | Temporary. It will be replaced. |
| In-person build event | Parked. No date, place or plan is published. |

## Open decisions

These are owner decisions. Nothing here is settled by the code.

- When staging stops, and when Hack Club Auth sign-in goes live.
- Shop: which items, which regions, and when ordering opens.
- The track-discount curve between the set levels.
- Flagships: how they are built and checked, and how General Requisition tickets are recorded.
- Custom Orders: tiers, limits, quote validity, cancellation and refunds.
- Eras: whether reviewers decide Era qualification; where a finished Era's total is kept; how the Era bonus is paid and stacked.
- Referral reward values and the milestone ladder.
- Toolbelt: the significant-use check.
- Hackatime: go-live and the provider contract.
- Order states and their names.
- Reviewer payments.
- Review: the fraud-score threshold for a first-pass approval; clawback when a ship is unshipped at an earlier stage; how first-pass payouts settle.
- A limit on AI use, if any.
- Journal media storage; public handle rules.
- Season length and cadence.
- Slack bot: model use and data handling for builders aged 13 to 18.
- Licences for some assets and reference material.
