# LOADOUT — Economy, Progression & Rewards Plan

This document owns all rules that affect XP, Ore, reward pricing, specialization, Requisitions, Custom Orders, seasons, and economic balance.

> **Ore is global. Tracks shape access and price.**

> Naming: the global currency was called Bolts until 2026-10-13. It is called Ore now and its icon is the ore gem. Old briefs, audits and manifests still say Bolts; they are records and are not rewritten.

> **Depth gives leverage. Breadth gives flexibility. Mastery gives access.**

> **Status check, 15 Dec 2026** (against `apps/landing/lib/platform`).
> - Matches code: the fixed 10 Ore per approved hour, rounded up after hours are rounded to 0.1 (`ledger.ts`); 10 Track XP per approved hour (`review.ts`); LV.20 as the cap, with the set level hours (`progress.ts`); the 15% at LV.15 rising to 20% at LV.20 (`progress.ts`); the 5 hour minimum for a repeat ship (`review-rules.ts`, `UPDATE_MIN_MINUTES = 300`; a resubmit after needs changes has no hour minimum); the ban freeze in section 12.1 (`review-actions.ts`, `moderation-data.ts`, `credited-progress-data.ts`); the Field Requisitions at LV.5, 8, 11, 15, 18 and 20, each 10% (`requisitions.ts`); the 400 Ore minimum and the 40% cap (`shop.ts`); the Toolbelt limits of two tools, 25 approved hours and the Ore amounts (`toolbelt.ts`).
> - Not built or not paid yet: the Era +10% bonus (no Era project tick, no payout); Toolbelt rewards (no code path pays them; `toolbelt_reward` is unused); General Requisitions and Flagships; the Research Mode bonus (no rule or numbers in code; research is not folded into the platform yet); Referral rewards; the Hackatime link (behind `HACKATIME_LINK_ENABLED`; its OAuth is not live, so Hackatime hours show as waiting).
> - Differs from the decision text: the discount between set levels is linear in approved hours (`discountForHours`), not one point per level. Owner to confirm.

## Decisions recorded through 2026-11-25

This table is the current decision summary and supersedes conflicting legacy prose below. This plan owns rates, Ore, prizes, and economic limits. Peer review was removed on 22 Oct 2026. The production participant platform and review service are not live; the repository contains staging implementations described in [staging posture](../docs/development/staging-posture.md).
| Topic | Agreed direction |
|---|---|
| Who it is for | High-school students aged 13–18. Use Hack Club teen verification; integration and operating details remain to be confirmed. |
| Open source | Every accepted project must be open source. |
| Tracking and journals | Hackatime is required for software; Lapse is required for Hardware. Every builder must write a project journal entry for each eight hours of development. Hardware ships require a bill of materials. Lapse recordings are visible only to the team; project pages and journals are public by default. |
| Review input | The team checks LOADOUT fit, validity, and evidence, then accepts or rejects each ship with a short written reason. Originality, Technical Depth, Execution, and Documentation guide that reason and produce no score. All projects, including Hardware, use the same team decision. |
| Review gate | Team acceptance only. There is no peer-review count, reviewer debt, journal-age gate, flag window, or penalty. |
| Rate | Every approved hour earns a fixed 10 Ore. There is no multiplier, percentile curve, or quality-based rate. Ore = approved hours × 10, before separate bonuses or deductions. |
| Track XP (owner, 14 Nov 2026) | Linear: 10 Track XP per approved hour, rounded down, all to the project's one track (owner, 15 Nov 2026). Levels stay gated by approved hours, so XP does not set level speed. XP is not given for equipping a tool. |
| Toolbelt rewards (owner, 14 Nov 2026) | Equipping builder: 50 Ore once per tool/project after the significant-use gate (the equipping project needs 25 approved hours). Maker: 10 Ore per verified user who passes the gate, capped at 500 Ore per tool/project per season. No Usage Milestones, no badges, no checkpoints, no seasonal pool. No Track XP from equipping. Detail in section 19 and [toolbelt.md](proposals/toolbelt.md). |
| General Requisition stacking (owner, 14 Nov 2026) | A General Requisition is a second ticket that works in any track (not track-bound) and stacks with the track discount and one Field Requisition. Combined cap 40%. It is earned only through a Flagship (reviewer-decided standout award), one per Flagship. One General Requisition per order; the 400 Ore minimum applies to both tickets. |
| Ore value (owner, 14 Nov 2026) | 10 Ore = $4.35 internal, up from $4.25. Shop Ore prices were repriced by 4.25 ÷ 4.35, rounded to 5 Ore, with items already at 400 or more held at 400 or more so Requisition eligibility is kept. This replaces the 15 Oct price values in the catalogue. |
| Levels 16–20 and discount cap (owner, 14 Nov 2026) | Max level is now LV.20. The whole curve was rescaled on 14 Nov 2026 so LV.20 is 275 approved hours: LV.5 23, LV.8 58, LV.11 104, LV.15 178, LV.18 236, LV.20 275 (replacing the owner's 35/90/160/275 set levels). The permanent discount is 15% at LV.15, rising one point per level to 20% at LV.20. With the permanent discount and one Field Requisition the most is 30%, which equals LV.20 plus one ticket; a General Requisition on top raises the combined cap to 40% (row above). These values replace the 25% cap and LV.15 maximum. Field Requisitions now sit at LV.5, 8, 11, 15, 18 and 20 (six per track, 10% each; no larger size, because above 10 points the 30% limit on a Field Requisition would cut it). LV.18 and LV.20 were added 14 Nov 2026. |
| External contributors | Open source is required. The first meaningful external contribution earns a separate achievement and +50 Ore. |
| Referrals | A referral counts only after the invited builder verifies, tracks and journals real work, and earns a first approved ship. Referral reward amounts and milestone ladder remain open. |
| Seasons and community rewards | Include achievements, seasons, seasonal quests, leaderboards, Community Eras, missions, and community rewards. Exact season cadence, quest values, and reward triggers remain open where not already fixed below. |
| Apple computer pricing (25 Nov 2026) | Any laptop is allowed. A MacBook or Mac desktop has a base price of 1.25 times the USD working price at the Ore rate, rounded to 5. iPads and the Apple Developer Program are not included. The $50 laptop grant is split into a PC grant (115 Ore, never for Apple hardware) and a Mac grant (145 Ore). Custom Order quotes for a Mac use the same factor. Detail in section 26.2. |
| Reward shop | Add a personal wishlist. Do not add a separate shop suggestion or voting system. Ore prices are the same in every region; availability and delivery may vary. |
| IRL and event-only systems | LOADOUT IRL is parked. Stasis-style inventory, rentals, NFC checkout, and manufacturing are reserved for the in-person event, not the online platform. |
| Open ideas | Keep Limited Drops and sponsor drops/challenges as unconfirmed ideas. A free tools-and-services directory is planned for later, limited to services confirmed for LOADOUT participants. |

## Rule status and remaining decisions

| Topic | Current rule | Still open | Public owner |
|---|---|---|---|
| Ore and quality | Team accepts or rejects each ship with a short written reason. Every approved hour earns a fixed 10 Ore. No quality score, multiplier, or payout curve. | Team review workflow and reason templates | `content/docs/review.md`, `progress.md` |
| Review operations | Team decision with a short written reason. Peer review, reviewer debt, flags, and penalties were removed on 22 Oct 2026. | Team review workflow | `content/docs/review.md` |
| Tracking and evidence | Hackatime for software, Lapse for Hardware, journal every eight development hours, required Hardware BOM, Lapse videos visible only to the team | Tracker integration, consent, retention, and exact hardware evidence workflow | `content/docs/tracking.md`, `project-types.md`, `shipping.md` |
| Referrals | Count only after verified builder's first approved ship | Reward values and milestone ladder | `content/docs/referrals.md` (planned) |
| Contributor achievement | First meaningful external contribution earns +50 Ore | How later contributions are recognized | `content/docs/progress.md` |
| General Requisitions | One-use 10% ticket in any track, stacks with one Field Requisition, 400 Ore minimum, earned only through a Flagship (14 Nov 2026) | Flagship reviewer checklist and ticket records | `content/docs/requisitions.md` |
| Shop | Wishlist included; prices uniform across regions; no shop-suggestion voting | Wishlist behavior, catalog operations, regional availability and delivery | `content/docs/pricing.md`, `prizes.md` |
| Shop and event ideas | Limited Drops and sponsor drops/challenges remain unconfirmed; free resource directory is planned later | Whether/when to scope these ideas and which services are actually available | Internal only until approved |
| Custom Orders | Relevant level, approved work, sufficient Ore and team fulfillment approval; program cancellation restores the Requisition | Tier levels and limits, quote validity, exact sourcing formula and cancellation/refund terms | `content/docs/custom-orders.md` |

Intermediate level-discount and XP curves, Research Mode bonuses, Custom Order details, and unconfirmed reward thresholds remain open. No answer or elapsed time automatically approves an open value. The agreed Field Requisition schedule is LV.5, LV.8, LV.11, LV.15, LV.18 and LV.20, six tickets per track (14 Nov 2026; it replaced the four-ticket schedule of 24 Oct 2026).


---

# 9. Quality Dimensions

LOADOUT Fit is a gate, not a quality dimension.

Once a project passes that gate, the team uses four dimensions to write its decision:

## 9.1 Originality
> Is the idea, implementation, or approach meaningfully interesting?

A known idea can still score well through:
- implementation
- unusual constraints
- technical architecture
- combination of systems
- novel hardware/software interaction

## 9.2 Technical Depth
> How much real technical challenge, understanding, and capability-building work is present?

Examples:
- low-level architecture
- algorithms
- protocols
- hardware
- networking
- performance engineering
- ML systems
- optimization
- graphics
- compilers
- runtimes
- distributed systems
- difficult integrations where the builder owns substantial technical work

Ordinary UI/product complexity alone does not score highly here.

## 9.3 Execution
> How successfully did the builder realize the technical capability they attempted?

Consider:
- correctness
- robustness
- usable interfaces
- measured performance
- hardware reliability
- integration quality
- whether the artifact actually works for its intended technical purpose

## 9.4 Documentation
> How well can another builder understand, verify, reproduce, or use the work?

Includes:
- journals
- README
- demo
- architecture explanation
- screenshots
- benchmarks
- failures
- lessons learned
- setup/reproduction instructions

Research Mode projects are expected to be especially strong here.

---

# 10. Flat Rate

Every approved hour earns 10 Ore, the solid-work baseline. There is no multiplier range, percentile curve, or Great-tier cap. A ship rejected by the team receives no payout.

Originality, Technical Depth, Execution and Documentation are the four quality dimensions. They guide the team's written reason and produce no score.

---

# 11. Ore + XP Formula

The current base award is:

```text
base Ore = approved hours × 10 Ore
qualifying Era bonus = base Ore × 10%
```

Twenty approved hours earn 200 base Ore. If the project qualifies for the Era bonus, that adds 20 Ore, for 220 total. Plan 11 owns Era qualification; Era stacking and exact rounding remain open.

Ore is global and spendable. A completed purchase reduces the available Ore balance. Spending does not remove XP, accepted projects or levels.

Track XP is a non-spendable award of 10 per approved hour, rounded down, all to the project's one track (owner, 15 Nov 2026). LV.15 is about 178 approved hours and LV.20 is about 275 after the 14 Nov 2026 rescale. The XP equation for intermediate levels is still open. Do not publish an exact award as a current rule.

---

# 12. Abuse Protection

Agreed protections:
- fabricated hours or evidence, copied work, or collusion can remove team access and trigger the program's fraud consequences;
- the team checks fit, validity, and evidence before it accepts a ship.

Keep the team's written reason short and specific.

## 12.1 A ban freezes Ore

Owner decision, 14 Dec 2026. A ban freezes Ore; it never takes Ore back. This is the rule the code follows (`project-credit-data.ts`, `review-actions.ts`, `moderation-data.ts`, `credited-progress-data.ts`), and the wording public text should use is "frozen", not "taken back".

**A banned person.**
- Nothing they hold is taken: confirmed Ore stays on their ledger and no ban writes a clawback.
- Their Ore cannot be spent: shop orders, order changes, Custom Orders and funding requests are refused while the ban holds.
- Their pending Ore is held: it is neither reversed nor confirmed while they are banned. A reviewer cannot approve a ship that would pay them (their own ship, or a team ship with their share), and a review step that would normally reverse pending Ore (changes requested, a fresh review cycle, back to the queue) leaves theirs in place.
- Nothing claws back their Ore while they are banned: an unship or an hours correction that would take Ore from them waits.
- Lifting the ban, or a temporary ban running out, unfreezes everything. Nothing has to be restored, because nothing was moved; their ships can be approved again and their balance can be spent.

**A banned teammate.** Their share is frozen with them. Because a team ship's approval would confirm their share, the whole approval waits until their ban is lifted; the other teammates' pending Ore stays pending meanwhile and is not lost. Reviewers can still ask for changes or ban the project.

**A banned project** (the review desk's confirmed ban, or a confirmed ban proposal, which also bans the person).
- Confirmed Ore it paid stays with whoever holds it.
- Its pending Ore stays pending (held), for every teammate. It is not confirmed while the project is banned; there is no project unban yet, so it stays held until the owner decides otherwise.
- Its approved hours stop counting anywhere: levels, Track XP, shop discounts and requisitions, Custom Order eligibility and hours.

**Other times Ore moves are unchanged.** An unship or a downward hours correction of someone who is not banned still claws back up to their balance, as before. Account erasure still reverses the erased person's pending Ore.

Open for the owner: whether a team ship should instead pay its unbanned teammates and hold only the banned teammate's share (that needs a step that confirms held Ore when a ban is lifted), and what happens to Ore held on a banned project if a project ban is ever reversed.

---

---

# 16. Referral System

Referrals are a planned feature. Reward bringing in **real builders**, not accounts. Reward values and the milestone ladder remain open.

## Verified Referral

A referral becomes valid when the new builder:
1. joins through the referral link
2. completes Hack Club teen verification
3. tracks meaningful work
4. writes journals
5. ships an approved project

The new builder's first approved ship is the qualification point. Referred-account abuse is covered by the existing anti-fraud policy.

Reward amounts, milestone counts, cosmetics, and any sponsor rewards remain unapproved examples. Building stays the main source of Ore.

---

# 17. Signal (removed 14 Nov 2026)

Signal, the external-attention bonus, is removed from LOADOUT. Toolbelt use is rewarded only through section 19.

---

# 19. Toolbelt Rewards (replaces Usage Milestones)

Usage Milestones were removed on 14 Nov 2026. Toolbelt rewards are the owner-decided rules that now apply:

- A builder who equips a shipped tool/project into their own project, with the significant-use gate passed (the equipping project needs 25 approved hours), receives **50 Ore once per tool/project**.
- The tool/project's maker receives **10 Ore per verified user** who passes the gate, paid as each user passes it, capped at **500 Ore per tool/project per season**.
- Equipping gives **no Track XP**.
- Recognition is limited to a Keystone tile for the most-equipped tool/project in each track. No badges and no seasonal pool.

The full gate, evidence rules and equip limits (up to two tool/projects per project, each with significant impact) are in the Toolbelt proposal, [plans/proposals/toolbelt.md](proposals/toolbelt.md). The reviewer checklist and the Keystone decision are still open.

---

# 20. External Contributor Achievement

Open source is required for every accepted project. Reward the first meaningful external contribution with a one-time achievement worth **+50 Ore**.

The contribution must materially improve the project and come from someone outside the project team. No typo farming, trivial changes, or fake contributor rings count. Any additional contributor achievements or rewards remain open.

---

# 21. Achievements

Achievements add small bonuses and profile recognition.

Examples:

- **FIRST TOOL** — ship a useful developer/tooling project
- **BARE METAL** — meaningful low-level systems work
- **BENCHMARKED** — publish real performance measurements
- **DOCUMENTED** — exceptional technical documentation
- **LOCAL BRAIN** — meaningful local inference/runtime work
- **IT'S ALIVE** — successful physical project
- **KERNEL PANIC** — ship an OS/runtime/kernel-level project
- **PACKET PUSHER** — networking/protocol project
- **SILICON CURIOUS** — first FPGA/accelerator project
- **FIRST OUTSIDE CONTRIBUTION** — a meaningful contribution from outside the project team; grants **+50 Ore** once per project
- **CLOCKED** — measured performance improvement
- **TOOLMAKER** — another builder genuinely uses your tool
- **PAPER CUT** — strong Research Mode ship

Rewards:
- badges
- profile cosmetics
- modest Ore
- seasonal progression

Achievements should not dominate the economy.

---

---

# 22. Seasons

Lifetime Ore, Digital Loadout artifacts, Track XP, and project history persist.

Competitive season rankings reset.

## Recommended Length

The program run is 80 days, and the platform budget is $300 for the run (owner, 25 Oct 2026). How the season lengths below fit inside that run is still open.

Launch:
- **Season 00: 4 weeks**

After validation:
- **6-week seasons**
- optional 1-week review/fulfillment cooldown

## Season Themes

Season themes should deepen LOADOUT's technical identity rather than make it general-purpose.

### S00 // BOOT
Build the first pieces of your technical stack.

### S01 // TOOLCHAIN
Developer tools, compilers, automation, debugging, workflow infrastructure.

### S02 // ACCELERATE
Compute, GPU, graphics, optimization, ML systems, efficiency.

### S03 // BARE METAL
Embedded, FPGA, electronics, low-level systems.

### S04 // NETWORK
Networking, servers, protocols, distributed systems, deployment.

### S05 // MEASURE
Research Mode, benchmarks, profilers, test infrastructure, reproducible technical experiments.

---

## Community Eras

Eras are a shared technical-progression layer, separate from competitive seasons. They use non-spendable Era Points, not a new currency. Approved projects that a reviewer marks as qualifying earn a separate **10% of their approved base Ore award**. Era qualification adds no Track XP and does not alter the quality multiplier or the four quality dimensions. The reviewer records a reason. No partial Era-bonus percent is used in the approved design.

Era bonus stacking, caps, contribution aggregation/reversal, and point thresholds remain open implementation decisions. Do not silently add the bonus to an existing rate or ceiling or expose an unapproved Era Points formula. The canonical behavior and pre-implementation gates are in [Plan 11](11-eras-and-community-progression.md).

If the parked physical weekend is ever revisited and approved, its projects use this same shared Era and this same reviewer-gated bonus. There is no event-specific Ore or XP rule; see [Plan 15](15-loadout-irl-ruhr.md). This is a cross-reference only and does not settle the open stacking/configuration questions above.

---

# 23. Seasonal Quests

Optional small challenges.

Examples:

## 2X
Improve a measured workload by 2×.  
`+50 Ore`

## LOCAL
Run something normally cloud-hosted on hardware you control.  
`+40 Ore`

## FIRST PCB
Design/order your first PCB.  
`+50 Ore`

## SHIP TO SOMEONE
Get another person to actually use/install your project.  
`+30 Ore`

## 100 USERS
Reach 100 genuine users.  
`+100 Ore`

## SMALLER
Reduce a build/model/storage footprint significantly.  
`+40 Ore`

Quests add variety, not the majority of payouts.

---

# 24. Leaderboards

Use multiple leaderboards.

## Season
Ore earned this season.

## Lifetime
All-time Ore.

## Hours
Approved hours.

## Track
Separate boards for:
- Tools
- Systems
- Compute
- Hardware

## New Builders
Only users who joined this season.

This keeps late joiners competitive.

---

# 25. Leaderboard & Community Rewards

Avoid large recurring Ore prizes and avoid **permanent global percentage discounts** for leaderboard position.

Permanent global discounts create a positive-feedback loop:

```text
WIN
→ PERMANENTLY CHEAPER SHOP
→ MORE EQUIPMENT
→ MORE BUILDING POWER
→ EASIER TO WIN AGAIN
```

Use rare **General Requisitions** instead. They are significant, but one-use. General Requisitions are part of LOADOUT's planned community-reward system. They are earned only through a Flagship (owner, 14 Nov 2026); the earlier wording that allowed community actions or achievements is superseded. The ticket is 10% (`REQUISITION_PERCENT`). Flagships are not built.

A General Requisition is earned only through a Flagship (14 Nov 2026), so seasons and leaderboard places do not award one. The earlier tiered season structure was removed; see git history. A track winner may still be considered for a Field Requisition in that track.

Possible non-economic rewards:
- season badge
- profile trophy
- limited merch
- sponsor reward
- featured project
- special hardware
- event invitation

General Requisitions should remain rare enough that receiving one feels exceptional.

---

---

# 26. Reward Shop, Field Pricing & Requisitions

The shop exists to **increase building capability**.

It should not drift into a broad lifestyle/reward catalog.

Every reward should pass:

> **Does this plausibly help someone build, test, run, measure, prototype, or learn harder technical things?**

The economy rule is:

> **Ore is global. Tracks shape access and price.**

And the progression rule is:

> **Your level always matters. Requisitions are the rare moments where specialization pays off much more strongly.**

### Shop Wishlist

Builders can save items to a personal wishlist to track what they are working toward. A wishlist does not reserve stock, lock the price, or guarantee availability. LOADOUT will not have a separate shop-suggestion or shop-item voting system.

Shop prices are the same Ore amount in every region. Regional availability, delivery, tax, and shipping terms may vary and must be shown before an order is confirmed.

## 26.1 Shop Departments

### Tools
- domains for developer tools
- hosting
- software/tool licenses where appropriate
- keyboards / macro pads
- portable displays
- USB hubs/docks
- debugging accessories

### Compute
- CPU cloud
- GPU cloud
- dedicated VM
- temporary GPU instance
- storage
- bare-metal compute
- GPU grants
- RAM
- NVMe / SSD

### Systems
- VPS
- databases
- object storage
- dedicated servers
- mini PCs
- networking gear
- NAS/storage hardware
- home-server hardware

### Hardware / Silicon
- ESP32
- RP2040
- Arduino
- Raspberry Pi
- FPGA boards
- sensors
- dev boards
- accelerator boards

### Lab / Hacker Tech
- Pinecil
- logic analyzer
- USB debug tools
- multimeter
- RTL-SDR
- Cardputer
- serial adapters
- bench accessories
- test equipment

### Maker
- soldering gear
- PCB grants
- 3D-printing credits
- filament
- 3D printers
- robotics components
- fabrication tools

### Major Upgrades
- GPU
- CPU / motherboard / RAM upgrade grants
- mini PC
- Framework Laptop
- laptop grant
- full workstation upgrade grant

### Experiences
Only when directly relevant to technical building:
- hackathon travel
- technical conference grant
- LOADOUT IRL attendance (parked; see Plan 15)
- workshop access
- builder weekend

Normally out of scope:
- food grants
- random fashion
- generic entertainment
- unrelated consumer electronics
- rewards with no plausible builder-capability connection

## 26.2 Every Item Has Field Affinity

An item records its base Ore price, related tracks, access requirements, Requisition eligibility, availability and region. The best matching track discount applies; track discounts are never added together.

**Historical (superseded 20 Nov 2026):** an earlier version of this plan recorded 200 Ore as the agreed sample price for a Raspberry Pi 5, replacing a still older 700-Ore illustration. Neither figure is the current working price. Treat 200 Ore as a historical illustration only.

**Working entry, 20 Nov 2026:** the working-catalog price for a Raspberry Pi 5 is 490 Ore, aligned with the public Docs ([Prizes & requests](../content/docs/prizes.md)) and the homepage planned-prizes block. It is provisional until the shop opens; no owner approval of a final price is implied. Hardware and Systems are relevant fields. A cross-track surcharge is still a candidate, so no automatic +10% markup is implied.

**Apple computers (25 Nov 2026).** Any laptop is allowed, and Apple computers cost more Ore per dollar. A MacBook or Mac desktop has a base price of its USD working price ÷ 0.435 × 1.25, rounded to 5. Level discounts and Requisitions then apply to that base as usual. The $50 PC laptop grant cannot pay for Apple hardware; the $50 Mac grant is 145 Ore.

**Catalog refresh (25 Nov 2026).** The working catalog gained build-focused items. The AirPods Pro and the Blåhaj plush stay as an exception to section 26.1, on the requester's instruction (26 Nov 2026). The Jetson Nano kit, which NVIDIA was phasing out, was replaced by the Orin Nano Super, and the Raspberry Pi 5 entry now means the 8 GB model. Items, USD figures and sources are in [the proposal](proposals/shop-hacker-items.md). All of these are provisional working prices.

There is no `normal_discount_cap_ore` field in the current product rule: the owner removed savings caps in Ore. Future platform design can choose its schema after the remaining rules are settled.

---

## 26.3 Three Access Classes

### OPEN EQUIPMENT
Most of the shop.

Anyone can buy it.

Relevant track experience improves the price.

Examples:
- ESP32
- storage
- hosting
- ordinary compute credits
- basic dev boards
- common tools

### SPECIALIST EQUIPMENT
Still normally buyable cross-track, but:
- outsiders may pay a larger markup;
- relevant track discounts matter more;
- Requisitions are especially useful.

Examples:
- FPGA starter boards
- mini servers
- larger PCB grants
- serious networking gear
- specialist debugging hardware

### MASTERY EQUIPMENT
A small minority of high-end or highly specialized equipment.

Requires a relevant track level.

Examples:
- high-end GPU grant
- advanced FPGA board
- larger server grant
- expensive oscilloscope/test equipment
- major 3D-printer/fabrication grant
- very large specialist Custom Orders

Target mix, not a hard law:

```text
~70% Open
~20% Specialist
~10% Mastery
```

Hard locks should remain rare.

## 26.4 Cross-Track Purchasing

Builders should be able to experiment outside their main field.

Example:

```text
USER
Compute LV.8
Hardware LV.0

ITEM
ESP32
Hardware // Open

RESULT
Can buy it.
Pays the configured cross-track price.
Does not receive a Hardware specialist discount.
```

This is intentional.

Someone should not need to build a Hardware project before buying their first microcontroller.

But someone who has invested in Hardware should get a better deal.

## 26.5 Permanent Track Discount

Related track levels give an ongoing discount, reaching 15% at LV.15 and 20% at LV.20 (owner, 14 Nov 2026). The precise intermediate curve remains open.
Use the best related discount for a multi-track item. Never add two track discounts. Discounts change the purchase price, not the Ore earned by a ship.

## 26.6 Expensive-Item Savings Cap

The older Ore cap model is retired. Permanent and Field Requisition discounts each use the base price and apply without a separate Ore savings cap. Their combined reduction is capped at 40% of the base price (owner, 14 Nov 2026; it was 25%).

For a 1,000-Ore eligible prize at LV.15:

```text
Base price                 1,000 Ore
Permanent discount (15%)     150 Ore
One Requisition (10%)        100 Ore
Final price                 750 Ore
```

The same calculation applies to more expensive eligible items. Control program exposure through approved catalog pricing, inventory and fulfillment decisions, not by silently restoring the removed caps.

---

## 26.7 Why Track Balancing Matters

Do not let one field become the obvious economic meta simply because it contains expensive products.

Bad:

```text
TOOLS
cheap domains

COMPUTE
cheap GPUs + laptops + everything valuable
```

That would cause builders to pick Compute for rewards rather than genuine interest.

Every field should have desirable progression across similar tiers:

| Tier | Tools | Systems | Compute | Hardware |
|---|---|---|---|---|
| Early | tool credits, macro/debug gear | hosting, storage | compute credit | ESP32, sensors |
| Mid | displays, tooling, debug hardware | mini PC/networking | RAM, SSD, GPU compute | Pi, solder gear, logic analyzer |
| High | specialist dev/test gear | server/NAS grant | GPU grant | FPGA, fabrication/3D printer |
| Mastery | specialized Custom Order | serious server setup | high-end accelerator | advanced FPGA/lab gear |

Balance around **desirability and capability**, not identical retail value.

Many rewards should be multi-track:
- SSD → Systems + Compute
- Raspberry Pi → Hardware + Systems
- portable display → Tools + Hardware
- mini PC → Systems + Compute
- FPGA board → Hardware + Compute
- logic analyzer → Hardware + Tools

## 26.8 Field Requisitions

Each track awards six identical Field Requisitions at levels 5, 8, 11, 15, 18 and 20 (the LV.18 and LV.20 ones added 14 Nov 2026). There are no I, II or Master variants in the current field-ticket model.

- Each ticket gives an extra 10% of the item's base Ore price as savings.
- The base price must be at least 400 Ore and the item's track must match.
- It adds to the permanent track discount; both use the base price, not a compounded remainder.
- One use, non-transferable, no expiry, maximum one Requisition per order.
- Combined permanent-plus-ticket discount is capped at 40% of the base price.
- It cannot bypass an equipment or Custom Order level requirement.
- A Custom Order quote must explicitly permit its use.
- If the program cancels fulfillment, restore the ticket. Broader buyer-cancellation terms remain open.

## 26.9 Minimum Item Value & Anti-Waste Protection

The minimum eligible base price is 400 Ore. The old 750/1,750/3,500 tiers and “percentage of possible allowance” rule do not apply to these identical tickets. A preview must show the actual extra saving and remaining ticket count before the builder confirms.

## 26.10 Redemption Confirmation Modal

Use one clear confirmation showing the base price, permanent saving, ticket saving, final Ore price, matching field and inventory change. State that using the ticket consumes it. Do not create a new quote or consume a ticket merely because a builder previews it.

---

## 26.11 General Requisitions

**Planned feature (owner, 14 Nov 2026).** The shop previews it; holding a ticket and using it on a real order needs a ticket record that is not built yet.

- A second ticket that works in any track and stacks with the track discount and one Field Requisition.
- Worth 10% of the base price, on an item of 400 Ore or more, one per order.
- Combined cap 40% of the base price.
- Earned only through a Flagship, one per Flagship. The Flagship rules are in [rewards and recognition](proposals/rewards-and-recognition.md).

The older three-tier version (General Requisition I, II and Master, not stackable) is superseded.

---

## 26.12 Requisition Inventory

Record the track, quantity, milestone provenance and whether a ticket is available, reserved, consumed or restored. Every field ticket has the same 10% benefit. Display matching eligibility and the actual saving rather than a tier or an “additional cap allowance”. Record program cancellations and restorations without deleting the original history.

---

# 27. High-End Aspirational & Mastery Rewards

**Equipment ideas, not an approved gate table.** These older configurations are illustrative. The current sample catalog below and the agreed exception for the enclosed printer and Framework 16 take precedence. Do not publish these example levels as settled requirements.

Show aspirational rewards from day one even when locked.

Example:

```text
FRAMEWORK LAPTOP
Base 8,400 Ore
Relevant: Tools / Systems / Compute
Access: Specialist or program-defined Mastery
Normal discount cap: manual

RTX GPU GRANT
Base 6,500 Ore
Primary: Compute
Access: Mastery
Requires Compute LV.8+
Requisition eligible

BAMBU LAB A1
Base 4,500 Ore
Primary: Hardware
Access: Mastery
Requires Hardware level

MINI SERVER
Base 3,200 Ore
Primary: Systems
Related: Compute
Access: Specialist
```

Long-term visibility matters, but visible does not mean immediately purchasable.

For every high-end item show:
- base price;
- user's current relevant track;
- level requirement if any;
- cross-track status;
- normal specialist price;
- final price after applicable discounts;
- Requisition eligibility;
- stock/region;
- levels remaining until unlock.

High-end items must be **individually balanced** so one track does not become the obvious economic choice.

---

# 28. Custom Orders

**Status:** The request/review/quote mechanism is agreed. Numerical tiers, limits, quote duration and buyer-cancellation terms below are candidates. Program-caused cancellation restores a Field Requisition. Only confirmed rules belong in public Docs.

Custom Orders are a flagship LOADOUT feature.

After enough real building, participants can request technical equipment that is **not in the normal shop**.

Custom Orders require:
1. enough global **Ore**;
2. the relevant **Track Level** or Custom Order tier;
3. program fit;
4. fulfillment approval.

> **A Requisition never bypasses a Custom Order level gate.**

## 28.1 Track-Based Custom Order Tiers

Track levels cap at LV.20. The tier levels below are candidates on that scale, not approved values:

### FIELD — LV.4
Small custom requests / unusual dev tools.

### POWER — LV.8
Mid-value specialized equipment.

### ROOT — LV.12
Higher-value hardware, compute, server, or test equipment.

### BARE METAL — LV.15
Highest-value/specialized requests for proven mastery.

Items that span tracks may accept the best relevant track or explicitly require two fields.

Example:

```text
CUSTOM FPGA ACCELERATOR BOARD

Eligible tracks
Hardware / Compute

Required
Hardware LV.8 OR Compute LV.10

Base Ore estimate
4,200 Ore
```

## 28.2 Cross-Track Custom Orders

Do not use Custom Orders to bypass the field economy.

If someone requests an item outside their developed fields:
- ordinary items may be approved with an appropriate cross-track markup;
- specialist items may require a higher price or minimum relevant level;
- mastery equipment keeps its level wall.

Example:

```text
User
Systems LV.9
Hardware LV.1

Request
Advanced FPGA board

Result
If configured as Mastery Hardware gear,
the request remains locked.
```

## 28.3 Requisitions on Custom Orders

Custom Orders may accept Requisitions only when the approved quote marks them eligible.

The same rules apply:
- one Requisition maximum;
- correct field or General Requisition;
- minimum purchase value;
- level gate already satisfied;
- confirmation modal;
- savings remain bounded.

Because Custom Order real-world prices can vary, the discount should be calculated from the **final approved Ore quote**, not the participant's original estimate.

## 28.4 Request Form

```text
ITEM
Framework Laptop 13

URL
https://...

ESTIMATED REAL PRICE
€1,049

WHAT CAPABILITY DOES THIS UPGRADE?
Local builds, FPGA tooling, GPU development,
travel development machine

TRACK AFFINITY
Systems / Compute / Tools

COUNTRY
Germany

YOUR RELEVANT PROGRESSION
Systems LV.10
Compute LV.8

ESTIMATED ORE QUOTE
8,420 Ore

REQUISITION
[ none selected ]

[ REQUEST REVIEW ]
```

## 28.5 Order State

```text
LOCKED / NOT ELIGIBLE
↓
ELIGIBLE TO REQUEST
↓
REQUESTED
↓
QUOTE / FULFILLABILITY REVIEW
↓
APPROVED
↓
OPTIONAL REQUISITION SELECTION
↓
FINAL CONFIRMATION
↓
ORE RESERVED / REQUISITION RESERVED
↓
PURCHASED
↓
SHIPPED
↓
DELIVERED
```

If the program rejects or cannot fulfill an approved purchase after reservation, release the Ore hold and restore the Requisition.

## 28.6 Rules

Allowed if:
- legal;
- safe;
- program compliant;
- meaningfully related to technical building capability;
- realistically fulfillable;
- within sponsor/program budget;
- available in the builder's country;
- shipping/tax is reasonable.

The item does **not** need to fund the exact project that earned the Ore.

That is intentional. The reward is for becoming a stronger builder.

---

---

# 29. Limited Drops

**Open idea only.** Do not promise limited stock, launch dates, or drop contents until a separate catalog and fulfillment decision is approved.

Example:

```text
DROP 003

3× Raspberry Pi 5
5× 1TB NVMe
10× $50 GPU compute
1× GPU
```

Drops give builders reasons to save Ore.

---

# 30. Sponsor Drops

**Open idea only.** Sponsor-provided products or service credits are not part of the confirmed reward catalog.

Examples:

```text
AI PROVIDER DROP
20 × $50 inference credits

HOSTING DROP
25 × server credit packs

FRAMEWORK DROP
1 × laptop

GPU COMPANY DROP
2 × GPUs
```

Sponsors can contribute products/credits instead of cash.

---

# 31. Sponsor Challenges

**Open idea only.** The track-specific challenge examples below are possibilities, not a confirmed sponsorship promise or participant entitlement.

Sponsor challenges should map directly to LOADOUT's technical tracks.

Examples:

## TOOLCHAIN CHALLENGE
Build a tool another builder can genuinely use.  
Special reward: developer hardware / tooling grant.

## COMPUTE CHALLENGE
Build a GPU, graphics, ML-systems, or performance project.  
Special reward: GPU / compute.

## HARDWARE CHALLENGE
Build embedded, PCB, robotics, or FPGA capability.  
Special reward: lab/dev hardware.

## SYSTEMS CHALLENGE
Build infrastructure, networking, runtime, storage, or server capability.  
Special reward: server credit / mini PC / networking gear.

Sponsor integration should be relevant to building, not just logo placement.

---

---

# 65. Economic Guardrails

Model program cost using the actual approved catalog, delivery cost, expected quantities, sponsor support and the maximum 40% purchase reduction. No Ore savings cap or total-hour limit is authorized by this section.

For example, 200 builders × 30 approved hours × 10 Ore issues 60,000 base Ore. Qualifying Era bonuses add separately. This is a scenario, not a participation claim or funded commitment.

Check concentration on expensive items, all six tickets in each track, cross-track access, supplier changes, stock and delivery costs. Keep any budgeting conversion internal; no fixed cash value for Ore is promised publicly. Do not count a discount both as a reduced price and as an additional cash purchase cost.

---

# 66. Ore Pricing Philosophy

Each item has a base Ore price. Calculate:

```text
permanent saving = base price × best related track discount
ticket saving = base price × 10%, when one matching ticket is eligible
final Ore price = base price − permanent saving − ticket saving
```

The maximum permanent rate is 20% at LV.20 (15% at LV.15); the maximum combined reduction is 40% (30% with only a Field Requisition). A ticket needs a base price of at least 400 Ore. The exact intermediate discount curve, any cross-track markup and rounding convention remain open. No hidden cap or surcharge should be inferred from older examples.

A Custom Order uses its final approved base quote. Show eligibility, each saving and the final balance before acceptance. The team's sourcing and tax/delivery treatment are still being settled. Do not publish a fixed `1 Ore = $X` conversion.

---

# 67. Example Launch Shop

These sample prices are working examples for planning copy, not final price promises, current stock or fulfillment commitments. Hours assume the solid-work baseline of 10 Ore per approved hour and no purchase discount.

**Working catalog, 20 Nov 2026, with the Framework 16 repriced as a prebuilt on 25 Nov 2026.** This table matches the public Docs ([Prizes & requests](../content/docs/prizes.md)) and the homepage planned-prizes block. All prices are provisional working values until the shop opens; this entry records alignment with the public copy and does not claim a new owner price approval.

| Item | Base Ore | Solid-work hours |
|---|---:|---:|
| ESP32 starter kit | 30 | 3 |
| Soldering iron kit | 80 | 8 |
| Raspberry Pi 5 | 490 | 49 |
| Samsung T7 SSD | 460 | 46 |
| Domain | 25 | 2.5 |
| A1 Mini printer | 615 | 61.5 |
| Enclosed printer | 1,020 | 102 |
| Framework 16 | 4,230 | 423 |

The enclosed printer and Framework 16 have no level requirement in this working catalog. Other specialist equipment gates and additional item prices remain undecided.
**Historical sample catalog (superseded 20 Nov 2026, kept for the record).** The earlier illustration read: ESP32 starter kit 50, soldering iron kit 60, Raspberry Pi 5 200, Samsung T7 SSD 160, domain 24, A1 Mini printer 500, enclosed printer 1,000, Framework 16 5,000 Ore. Do not use these as current prices.

---

# PART III — CANONICAL V4 ECONOMY INVARIANTS & OPEN CONFIG KNOBS

This section exists so implementation does not accidentally revive an older draft rule.

## Fixed Product Rules

Use the decision table at the top of this document and current sections 10, 11, 17, and 26 as the rule owners:

- Four tracks, Research Mode as a modifier, twenty lifetime levels (LV.16 to LV.20 added 14 Nov 2026).
- Spendable global Ore; Track XP of 10 per approved hour, all to the project's one track.
- Approved hours × 10 Ore.
- Every accepted project is open source. First meaningful external contribution grants the project achievement and +50 Ore.
- Hardware ships require a bill of materials. Hackatime is required for software, Lapse for Hardware, and journals are required at least every eight development hours.
- Every ship needs a team decision with a short written reason; the payout is a fixed 10 Ore per approved hour.
- Public project pages and journals by default; Lapse recordings are visible only to the team.
- LV.15 at about 178 solid-work hours in one track; LV.20 at 275 hours (XP curve still open).
- Permanent track discount reaches 15% at LV.15 and 20% at LV.20; use the best related track.
- Six identical 10% Field Requisitions at LV.5, LV.8, LV.11, LV.15, LV.18 and LV.20; 400-Ore minimum base price.
- One ticket per order, no expiry or transfers, no bypass of equipment levels.
- Combined reduction capped at 40% of the base price.
- Program cancellation restores a Field Requisition.
- No total limit on legitimate hours or projects; repeat ships need five new approved hours and new work.
- Lifetime progress persists across Seasons and Eras.
- Shop prices in Ore are the same in every region; item availability and delivery can vary by region.
- A General Requisition is a one-use 10% ticket that stacks with one Field Requisition and is earned only through a Flagship (section 26.11).

No older example, fallback default or unpublished candidate silently changes these rules.

---

## Working Values To Pilot-Test

The following remain open: intermediate discount and XP curves, the XP quality equation, any Research XP bonus, cross-track markup, referral reward values, the Flagship reviewer checklist, Custom Order tier values, and buyer-refund terms. Limited Drops and sponsor drops/challenges remain open ideas, not approved program features. See the calibration worksheet (removed; see git history). Do not treat an open item as an entitlement.

---

## Questions To Resolve Before Public Season 00

1. Exact XP award formula and intermediate thresholds. (Track allocation precision was resolved on 15 Nov 2026: one track per project, no split.)
2. Research bonus amount and qualification criteria.
3. Full level-discount curve, rounding and cross-track pricing.
4. Referral reward configuration.
5. The Flagship reviewer checklist and General Requisition ticket records; determine if and when open drop/sponsor ideas receive a separate approval.
6. Custom Order tiers, limits, landed-cost formula, quote validity and cancellation/refund terms.
7. Confirmed inventory, regional delivery/tax terms and operational launch readiness.

Store eventual configuration in one authority rather than scattering independent constants through implementation or Docs. This document does not implement accounts, review, orders or fulfillment.
