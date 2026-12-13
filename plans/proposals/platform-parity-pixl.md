# Platform parity with Pixl

**Status:** Internal 22 Nov 2026 gap snapshot. Owner decisions: the eight original open questions answered "same as Pixl", plus reviewer pay settled as 2 Ore on approval or ban and 1 Ore on needs-changes. This plan records what those decisions meant, the gaps found by three read-only mappings of `references/pixl` against `apps/landing`, and the proposed work order. The repository now has participant and reviewer staging implementations; several gaps below have since changed. Full production parity has not been verified, and this plan claims no live service. Plans 01, 02, 05 and 11 keep ownership of their own policy; this plan owns only the parity work and points at them.

`references/pixl` is pinned to upstream `ac9f0b46ac594be3a7fd712851408311662ce544` (hackclub/pixl main, 13 Dec 2026). The reviewer desk port was copied from `1468ba69`, and the comparisons below keep that historical value. Reading it is fine; nothing in it is edited.

## 1. How the comparison was made

Three read-only mappings, each comparing one area of Pixl with LOADOUT and writing nothing:

| Area | Pixl source | LOADOUT source |
| --- | --- | --- |
| Review pipeline | `apps/internal-dashboard/lib/robert*.ts`, `reviewAccess.ts`, `app/actions.ts` | `apps/landing/lib/platform/review-rules.ts`, `review-actions.ts`, `lib/platform/fraud/` |
| Permissions | `lib/reviewAccess.ts`, `lib/fulfillmentAccess.ts`, `lib/roles.ts`, env lists | `lib/reviewer/access.ts`, `lib/platform/session.ts`, `lib/platform/review-rules.ts`, role grants in `prisma/schema.prisma` |
| Shipping and fulfilment | `lib/fulfillment*.ts`, `app/fulfillment/` | `apps/landing/lib/platform/orders*.ts`, `fulfilment-data.ts`, `shop-rules.ts`, `apps/landing/reviewer-dash/` |

At the time of the 22 Nov mapping, `lib/platform/` was database-backed and `apps/landing/reviewer-dash/` used an in-memory sample store. The current order actions now use the database-backed APIs; see the source check below. The earlier description of two separate fulfilment paths is historical.

## Current source check (10 Dec 2026)

- The reviewer desk's `actions-ops.ts` now uses `orders-data.ts` and `fulfilment-data.ts`. The database stores tracking number, carrier, supplier and shipper; the buyer order page shows tracking. Staff cancellation refunds through the ledger, and ship/grant actions create fulfiller payouts. Each action is a database transaction; packing and shipping remain separate, intentional order states.
- `review-data.ts` now passes collaborator and pending-invite IDs. Verdict actions create pending `ReviewPayout` rows. The first-pass/final settlement path is still incomplete: no verdict action settles or cancels the earlier pending row, and staff payment is separate.
- The reviewer-dash funding amount action still changes sample data only and refuses real project IDs; the database funding-ledger function is not wired to that action.

These are staging implementations, not production services.

## 2. Decisions (owner, 22 Nov 2026)

The first eight are "same as Pixl". Reviewer pay in row 9 is an owner rate above Pixl's dollar value, recorded deliberately; section 6 explains the difference.

| # | Question | Pixl rule | Effect on LOADOUT |
| --- | --- | --- | --- |
| 1 | Does the fraud score gate the next stage? | Yes. A real score moves the project from `fraud_review` to `second_review`. A score of 4 or less only adds an alert. | Change from advisory to gating. Needs a parking state between first pass and second pass, which LOADOUT does not have today. |
| 2 | Keep the human fraud triage? | No. Pixl dropped it when it adopted Robert. | Drop `recordFraudTriage` and the `canGiveSecondPassVerdict` triage gate. The score and Robert's note are the evidence the second pass reads. |
| 3 | When is a ship sent to the fraud service? | After first-pass approval only. | Narrow submission from `submitted` and first pass to after first-pass approval. `ROBERT_SUBMIT_STATES` already has the switch; the candidate rule needs the parking state from #1. |
| 4 | What happens when the fraud service is unset? | Every project parks. | Park instead of `{ disabled: true }` and carrying on. A missing key must stop approvals, not silently pass them. |
| 5 | Unship from which stages? | Fraud review, second review and approved. | Extend `mayUnship` beyond `approved`. A stage with no credit yet needs no clawback; the ledger plan must say so explicitly. |
| 6 | Do fulfillers get paid? | Yes: 6 pixels per item, 2 per grant, credited at settlement. | Pay in Ore, rounded up to the next whole Ore: 2 per item, 1 per grant (owner, 22 Nov 2026). Detail in section 6. |
| 7 | May an owner fulfil their own order? | Yes, since 14 Nov 2026. | Drop the own-order refusal in `canCommit`. The sample store already says "nobody fulfils their own order, owners included", so the desk copy, the rule and its test all change together. |
| 8 | Per-option stock? | Yes, `shop_option_stock`. | Already in place in LOADOUT (`ShopOptionStock`, `stockNeeds`, `hasStock`). Nothing to port; the desk's sample stock display should read the real table when the pages are wired. |
| 9 | Reviewer pay | Admin-configurable per verdict; currently 4 px approval, 2 px needs-changes, 4 px ban. | 2 Ore approval and ban, 1 Ore needs-changes (owner, 22 Nov 2026). Detail in section 6. |

## 3. Corrections to the first report

Three findings were wrong. They were checked against `prisma/schema.prisma` after the mapping returned.

| First report said | Actually |
| --- | --- |
| "No collaborator or invite table exists, so self-review is never applied." | `ProjectCollaborator` exists with `invited`, `accepted` and `declined`, and `SelfReviewException` exists for the exception path. At the 22 Nov snapshot, `review-data.ts` passed empty collaborator lists. The current payload now loads and passes those IDs; see the source check above. |
| "The database has no field for the claiming fulfiller." | `FulfillmentCommitment.fulfillerId` exists, with `committedAt` and `doneAt`. The 22 Nov snapshot found that desk claims used the sample store; current order actions now call the database-backed commitment API. |
| "No inbound path for Robert's outcome." | `lib/platform/fraud/robert-sync.ts` polls pending rows and records `cleared`, `flagged` or `error` as append-only `FraudCheck` rows. It is polling, not a signed webhook plus reconcile job, and it is deliberate. |

Those findings describe the 22 Nov source snapshot. The current source check above records the staging changes since then; the remaining gaps still need to be verified against current code before being treated as work.

## 4. Gaps recorded in the 22 Nov snapshot

### Fulfilment

- At the time, the desk's order actions wrote to the in-memory sample store (`reviewer-dash/app/actions-ops.ts` imported `opsStore` and `patchOrder` from `lib/sample/ops`). The current order actions use database-backed APIs.
- The mapped schema had no tracking number, carrier, supplier or shipper fields. Those fields and buyer tracking are now present in staging.
- Pack and ship were described as separate writes without a transaction. Current code treats them as separate states, with each action recorded transactionally.
- The 22 Nov buyer order page showed status only; the current page shows tracking once shipped.
- The mapped owner-cancel path did not refund Ore. The current database-backed staff cancellation refunds through the ledger.
- The mapped flow did not settle fulfiller payouts. Current ship and grant actions create fulfiller payout ledger entries.
- The reviewer-dash funding amount action still changes sample data only; real project IDs are refused and the platform funding-ledger function is not connected to it.

### Review pipeline

- The score is advisory (`robert-outcome.ts`: "Neither moves the project, sets triage or sends a DM"), which decision 1 reverses.
- Submission is wide, before first pass, which decision 3 narrows.
- The human triage is the only decider, which decision 2 removes.
- Unship is owner-only and `approved`-only (`mayUnship`), which decision 5 widens.
- An unset Robert config answers `disabled` and continues, which decision 4 reverses.

### Permissions

- The self-review payload is empty, so a collaborator can review their own project today.
- Review and team actions write no per-action audit row. Pixl writes one per action.
- Builder privacy redaction is not confirmed in the review payloads.
- The second-pass environment list is not ported. LOADOUT uses role grants instead, so this is a policy question, not a code gap.

## 5. Proposed work order from the 22 Nov snapshot

This sequence was proposed on 22 Nov, not recorded as a current task list. Check each item against current source before starting work, and use [the current workflow](../../docs/development/WORKFLOW.md) for branch and release steps.

### Step 1: Persist fulfilment

1. Add the missing `ShopOrder` columns: tracking number, carrier, supplier, and the person who shipped it. A migration, with the schema comment naming the owning plan.
2. Move the desk's order actions off `lib/sample/ops.ts` onto `lib/platform/orders-data.ts` and `fulfilment-data.ts`. Keep the sample store only for local test accounts, the same way `sampleShipsOn()` gates sample ships.
3. Make claim, pack and ship compare-and-set on the current status inside one transaction, so two fulfillers cannot both move the same order.
4. Show tracking to the buyer on the order page. This is a UI change, so it needs a scoped design brief before the code.
5. Delete the sample fallback from the orders path once the real path is the only one.

### Step 2: Review pipeline

1. Add the parking state between first pass and second pass.
2. Make any real score advance the project; a score of 4 or less flags it with the alert visible but still advances, as in Pixl. A low score never bans or rejects on its own.
3. Remove the human triage and its gate.
4. Narrow submission to after first-pass approval.
5. Park every project when the Robert config is unset.
6. Widen unship to fraud review, second review and approved, with clawback only where credit exists.
7. Create a `ReviewPayout` row at each verdict: 2 Ore on approval or a confirmed ban, 1 Ore on needs-changes. A first-pass approval stays pending until the final verdict settles, with no cut for an overturned first pass.

### Step 3: Permissions

1. Fill `collaboratorIds` and `pendingInviteIds` from `ProjectCollaborator`, and enforce self-review against them, with `SelfReviewException` as the documented exception. Exceptions are project-scoped and lift accepted collaborators and pending invitees for that viewer only; an owner may never review their own ship, and a person-wide or expired grant does not count.
2. Write a per-action audit row for review and team actions. The second-pass list is the `second_pass` role grant plus an optional `LOADOUT_SECOND_PASS_EMAILS` override that can only promote someone who is already a reviewer and never overrides `no_review`. Slack profile links are staff-only; DMs are outbox placeholders marked not live until the integration is real.
3. Confirm builder privacy redaction in the review payloads.
4. Record the owner-fulfil change (#7) in the desk copy and the tests. The rule already lets an owner fulfil their own order (`canFulfilOwnOrder` in `apps/landing/lib/platform/shop-rules.ts`).

### Step 4: Money

1. Refund owner cancels through the ledger, with an audit row.
2. Settle fulfiller payouts in the database at ship, keyed to the order and the fulfiller.
3. Wire up funding so it saves.

### Step 5: Docs

Update Plans 01, 02, 05 and 11 with the rules settled here, and the port map (`apps/landing/reviewer-dash/ADJUSTMENTS.md`). Plan 05's order flow still says `RECEIVED → APPROVED → PURCHASED → SHIPPED → TRACKING → DELIVERED`, while current code uses `placed → packed → shipped → delivered` and handles `cancelled` as a separate outcome. This is an unresolved owner policy decision; confirm the canonical flow before aligning the plan and code.

## 6. Fulfiller payout and open values

### Fulfiller payout (settled 22 Nov 2026)

Pay Pixl's value in Ore, rounding the converted amount **up** to the next whole Ore. The owner chose the ceiling rule; it is a rounding rule, not a new rate.

```text
payoutOre = ceil(payoutPixels × pixelValueUsd / oreValueUsd)
pixelValueUsd = 0.10   (Pixl)
oreValueUsd   = 0.435  (10 Ore = $4.35)

item  = ceil(6 × 0.10 / 0.435) = ceil(1.38) = 2 Ore
grant = ceil(2 × 0.10 / 0.435) = ceil(0.46) = 1 Ore
```

Cross-check: Pixl's base-to-max payout is $4–6 an hour, which is 40–60 pixels, so 6 pixels is 10–15% of an hour. 10–15% of LOADOUT's 10 Ore an hour is 1–1.5 Ore, the same band as the converted 1.38. Because Ore is whole, the paid value sits above Pixl's: 2 Ore is $0.87 against $0.60, and 1 Ore is $0.435 against $0.20. Recompute with the formula if either currency value changes.

### Reviewer pay (settled 22 Nov 2026)

| Verdict | Payout |
| --- | --- |
| Approval, including first pass | 2 Ore |
| Needs changes | 1 Ore |
| Confirmed ban | 2 Ore |

Pixl's live settings are 4 px on approval and 2 px on needs-changes after the ×0.7 rescale in migration 0194, with a flat 4 px for a ban. At $0.10 a pixel that is $0.40 and $0.20. The owner chose 2/1/2 Ore: 2 Ore is $0.87 and 1 Ore is $0.435, so this pays 2.175× Pixl in dollar terms. It is a deliberate choice, not the round-up conversion used for fulfiller pay.

A first-pass approval creates a pending `ReviewPayout` row. The 22 Nov decision says it should stay pending until the final verdict, with no cut for a rushed review, an unopened repo, an overturned first pass or a later hours correction. Current verdict actions create pending rows, but do not settle or cancel the first-pass row when a later verdict arrives; a data helper, `markReviewPayoutPaid`, can mark a row paid, but no staff action or page calls it. This settlement gap remains in staging and needs code-owner follow-up before any live payout service.

### Open values

| Value | Provisional | Why it is not settled |
| --- | --- | --- |
| Score threshold | 4 or less flags | Pixl's own fraud band. Carried over unchanged. |
| Unship at fraud review and second review | No clawback | There is no confirmed credit at those stages. Confirm before the code assumes it. |
| First-pass payout settlement | Stays `pending` | `ReviewPayout` has no "settled" status, so a final verdict does not yet close the first-pass row. Decide whether to add a status or close it when the final verdict lands. |

Nothing here is a public claim. No participant-facing copy changes until a step ships and Plan 05 records the rule.

## 7. What this plan does not do

- It does not approve a live shop, ordering, fulfilment or delivery service.
- It does not settle prices, stock levels or reward values.
- It does not change the four quality dimensions, the four tracks, Research Mode, or the 13–18 age policy.
- It does not port anything else from Pixl that the mappings did not name.
