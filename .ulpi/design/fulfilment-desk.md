# Fulfilment desk (slim, LOADOUT-owned)

**Status:** brief for the 14 Dec 2026 rebuild on `feat/fulfilment-desk`. Not reviewed by the owner yet. Replaces the Pixl-ported desk recorded in the removed `reviewer-fulfilment.md` (git history keeps it). Staging only: there is no live ordering or fulfilment service, and nothing here claims one.

Scope: the staff side of shop orders and Custom Orders on the review host. Files: `app/(reviewer)/reviewer/fulfillment/**`, `app/(reviewer)/reviewer/fulfillers/page.tsx`, `lib/platform/fulfilment-desk*.ts`, the desk's own stylesheet. The participant order pages are not redesigned.

Binds to: [the design system](../../docs/design/system/design-system.md) via [`DESIGN.md`](DESIGN.md), and the staff frame in [`reviewer-shell-v2.md`](reviewer-shell-v2.md). The desk keeps the quiet staff look: the `hc-*` tokens and components in `reviewer-dash/app/_ui/` (`admin.css`, `ui.tsx`). No paper look, no `--pf-*` tokens, no new colour or font.

## Owner decisions this brief implements

- Fulfilment stays in LOADOUT for now. Hack Club's shared platform may replace it later, so the desk is small and can be deleted as one folder plus one library file.
- Four active stages, then an end: **Placed → Sourcing → Ordered → Shipped**, then **Delivered** or **Cancelled**.
- One list with filters and search, and one order page. Custom Orders sit in the same list behind a type filter.
- Kept: claiming and **My queue**, the **over-budget check**, a **printable A6 label**, and the **fulfiller roster** as data.
- Dropped: the pipeline bar, the funding disclosure, the leaderboard and stats, tickets inside the desk, the separate Custom Orders desk, and the sample (fixture) orders.
- Addresses come from Hack Club Auth (HCA), not from a checkout form. The address scope is off unless `LOADOUT_HCA_ADDRESS=on` **and** HQ has ticked the scope on the HCA app page. Without it the fulfiller sees a clear "ask the buyer in Slack" state.

## Design read

Reading this as: a work queue for three to ten volunteer fulfillers and an owner, used in short sessions on a laptop and sometimes a phone, with the stakes of handling young people's home addresses. Register: product. Dials: variance 2, motion 1, density 6. Direction: the staff desk's existing utilitarian language, made smaller. The one idea: **the order page always says the next step for you, in words, at the top**, so nobody has to read a pipeline to know what to do.

Counterfactual check: a generic admin template would add a KPI strip and a stage bar. Both are banned here by owner decision; the list and the next-step panel carry the job.

## Stages (one mapping, in code)

No new order status in the database. The stage is derived (`deskStage` in `lib/platform/fulfilment-desk.ts`):

| Stage | Database | Meaning |
|---|---|---|
| Placed | `placed`, no open claim | Waiting for a fulfiller |
| Sourcing | `placed` with an open claim | A fulfiller is finding the item within budget |
| Ordered | `packed` | Bought from a supplier; cost recorded |
| Shipped | `shipped` | Tracking recorded; the buyer sees it |
| Delivered | `delivered` | Done (owner marks it). Old grant orders show here with "Sent as a grant". |
| Cancelled | `cancelled` | Refunded and restocked |

Existing rows render with no migration. The buyer's own order rail keeps its words for now (open question for the owner).

## Pages

### `/fulfillment`, the list (fulfillers and owners)

Header: h1 "Fulfilment" (or "My queue"), one line of description, then the toolbar.

Toolbar, all state in the address so a view can be bookmarked and Back works:

- **Search** (`q`): order number, item name, buyer handle. Buyer name and handle only match orders the viewer may see buyer details for (claimer or owner).
- **Stage** (`stage`): Open (default: Placed, Sourcing, Ordered, Shipped), each of the six stages, All. Links styled as the existing filter chips with `aria-current`.
- **Type** (`type`): All, Shop, Custom.
- **My queue** (`mine=1`): orders the viewer holds a claim on that are not done. A toggle link.
- **Over budget** (`flagged=1`): flagged shop orders only.
- **Fulfiller** (`fulfiller=<personId>`, owners only, set from the roster): orders that fulfiller claimed or shipped. Shown as a removable chip with their name.
- Paging: 25 per page, newest first, Previous and Next links.

Rows: one table (`hc-table` via `Table`). Columns: Order (number, or "Custom" plus a short id), Item (first item and "+ N more"), Stage (badge, text always present), Country, Ore and budget ("120 Ore · $52.20"), Claimed by ("Unclaimed" in muted text, or "You"), Placed (date). An "Over budget" badge sits next to the stage. The order number is the row's link (one link per row, not a whole-row click target). Custom rows show the Custom Order status in the Stage column ("Submitted", "Quoted", "Accepted", …).

Under 760 px the table becomes stacked rows (`fd-rows`): order number and stage on the first line, item on the second, country, Ore and claimer on the third. No sideways scroll.

### `/fulfillment/[ref]`, the one order page

`ref` is `lo-1234` for a shop order or `co-<id>` for a Custom Order. An unknown ref is the plain 404.

Layout: header (back link "All orders", h1 "LO-1234", stage badge, type), then two columns from 1024 px (main 1fr, side 340 px, side first in source order so it reads first on phones and in a screen reader):

**Side: Next step panel (`fd-next`)**, a `Card` with:
- One sentence saying what happens next for *this viewer* (table below).
- The one primary form for that step.
- Secondary actions under a rule: Flag over budget, Clear flag (owner), Take over (owner), Cancel and refund (owner), Correct shipment (owner), each a `<details>` disclosure holding its small form, so only one form is open at a time and nothing jumps.
- Every error from the server comes back as a `Callout tone="danger"` at the top of the panel with the reason in words.

| Stage | Viewer | Sentence | Primary form |
|---|---|---|---|
| Placed | fulfiller | "Nobody has this yet. Claim it to see where it ships." | Claim order |
| Placed | buyer themself (not owner) | "This is your own order. Another fulfiller has to take it." | none |
| Sourcing | claimer | "Find it for $X or less, buy it, then record what you paid." | Mark ordered: Bought from, Cost in USD |
| Sourcing | someone else | "Name is sourcing this." | none |
| Sourcing, flagged | claimer | "Waiting for an owner: this is flagged over budget." | none |
| Sourcing, flagged | owner | "Name flagged this over budget: <note>." | Approve over budget (clears the flag) |
| Ordered | claimer | "Bought. Ship it and add the tracking number." | Mark shipped: Carrier, Tracking number |
| Shipped | owner | "Shipped with <carrier> <tracking>. Mark it delivered when it arrives." | Mark delivered |
| Shipped | others | "Shipped. An owner marks it delivered." | none |
| Delivered / Cancelled | anyone | "Done on <date>." / "Cancelled on <date> and refunded." | none |

**Main column:**
1. **Steps**: an ordered list of the five steps with the date each was reached ("Placed 12 Dec", "Sourcing 12 Dec", "Ordered —"). Text and a check glyph mark reached steps; colour is never the only sign. A cancelled order shows "Cancelled 13 Dec" in place of the remaining steps. This is the single order's progress, not a pipeline across orders.
2. **Ship to** (`fd-shipto`), the address panel, five states:
   - *Hidden*: viewer is not the claimer or an owner. "Claim this order to see where it ships." plus the country.
   - *Available*: name, address lines, postcode, country. A "Shipping label (A6)" link to the label page.
   - *Not available*: "Address not available. Hack Club Auth did not share one for this order. Ask the buyer in Slack before you ship." with a Slack link when the buyer has a Slack id, else their handle. Shown when the scope is off, the buyer has no address in HCA, the order predates the scope, or the stored value cannot be read.
   - *Removed*: delivered or cancelled. "The address was deleted when this order was delivered." (or cancelled).
   - Owners and claimers only ever see the address on this page and the label; it is never in the list, the search, the audit rows or the logs.
3. **Items**: table of item, option, quantity, Ore each, line total; total Ore.
4. **Budget**: "Budget $52.20: 120 Ore at $4.35 per 10 Ore." Once ordered: "Paid $48.10, $4.10 under budget." or "over budget, approved by an owner."
5. **Buyer**: handle and country for everyone; display name for claimer and owner. A Slack link when known.
6. **History**: the order's status events, newest last, with who and when.

**The label** (owner request, 24 Dec 2026): its own page, `/fulfillment/label/[ref]`, for shop orders, linked from Ship to. It has the address access rule exactly: the claiming fulfiller or an owner, and everyone else gets the same 404 as a missing order. A view of the label is audited as "label viewed" and a refusal as a denied label view, with the order number only. An allowed viewer with nothing to print (no address, address deleted, or no parcel) sees one sentence saying why. The page shows an A6 (105 × 148 mm) sheet and one "Print label (A6)" button (`window.print()`); printing gives only the sheet (`@page { size: 105mm 148mm; margin: 0 }`). Lines: "LOADOUT", Ship to, name, address lines, country, then a footer with the order number and item count. No contents list beyond the count, no Ore value (customs and privacy). The order page does not print a label itself, and the link is not prefetched, so no view is recorded until it is opened.

**Custom Order page** (same route, `co-` ref): header and Steps replaced by the request card (item, supplier link, specifications, technical use, project link, country, submitted), the current quote, quote history and status history, and in the side panel the existing decision forms (issue quote, ask for changes, decline) for people who may decide (owner or reviewer, as before). An accepted Custom Order says: "Accepted. Custom Orders are not fulfilled through this desk yet; arrange it with the owner." (open question for the owner).

### `/fulfillment/airbridge-preview` (fulfillers and owners)

Owner request, 24 Dec 2026, replacing the earlier decision to drop it. Linked from the list header. Read-only diagnostics of what `AirbridgePreviewCheck` holds: a "Not connected" notice, the stored, never verified and last attempt figures, then up to 100 records, never verified first. No live client, write, action or network call, and no sample data. With nothing stored it says so. See [operations-airbridge.md](operations-airbridge.md).

### `/fulfillers`, the roster (owners)

One table: Fulfiller (display name, handle), In queue (open claims), Shipped (orders they moved to shipped), Last active (latest claim or shipment), Alerts (on/off, read only; fulfillers change it in Slack), and actions: "Orders" (links to the list filtered by that fulfiller, stage All) and Remove. Above it, an Add form: one field, "Handle or Slack ID", and the button "Add fulfiller".

Since 23 Dec 2026 (shop-fulfilment-gaps.md) each name opens `/fulfillers/[id]` (owners): totals, open claims, shipped history and payouts, read only; `/fulfillment/grants` (owners) lists grants and digital items with CSV records and a bulk "Mark sent".

The roster is data, not code: a fulfiller is a person with the `fulfiller` role grant, and their `Fulfiller` row holds their claims and alert opt-in. Adding writes both in one audited transaction; removing deletes the grant and turns alerts off, keeps the history, and is refused while they hold an open claim ("Take over or finish their 2 open orders first."). The Team & roles page can still grant the role; the first claim creates the `Fulfiller` row.

## States

- **Loading**: server-rendered; no spinners. Buttons show their pending label ("Claiming…").
- **Empty list**: one `EmptyState` with a sentence for the filter: "Nothing waiting to be claimed.", "Nothing in your queue.", "No orders match "<q>".", "Nothing flagged over budget."
- **No database**: list and roster show `NotAvailableYet` ("The orders database is not connected here."). Actions refuse in words.
- **Stale form**: a compare-and-set refusal says "The order changed while you were looking. Reload and try again."
- **Not allowed**: a role without access is redirected by the guard as today; a builder or signed-out visitor gets the plain 404.
- **Address scope off**: every visible address panel shows *Not available*; nothing else changes.
- **Narrow screens**: list rows stack; the order page is one column with the Next step panel first.

## Over-budget check (rule, in code)

`budgetCents = floor(totalOre × 435 / 10)` (the one rate, `USD_PER_TEN_ORE`). Marking an order Ordered with a cost above the budget is **refused**. To approve it, an owner or fulfilment lead enters the most that may be spent; a purchase above that amount is refused and can be flagged again. An approval from before an undone shipment no longer counts. Flagging needs a note (supplier and price). While flagged, Mark ordered is refused. This is the `checkOrderedCost` rule, unit tested.

## Accessibility

- Landmarks from the shell; each page has one h1. Panels are `<section aria-labelledby>`.
- Filters are links with `aria-current="page"`, grouped in `<nav aria-label="Filter orders">`. Search is a `role="search"` GET form with a visible label for screen readers.
- Table has real `<th scope="col">`; stacked rows on phones are an `<ol>` of articles with the order number as the heading.
- Stage and flags are always words; badges add tone only.
- Steps list is an `<ol>`; reached steps carry "done" in text for screen readers.
- Forms: visible labels, `required`, `inputMode="decimal"` for cost, errors announced in a `role="alert"` callout.
- Targets at least 40 px (44 px under 760 px, the shell rule). Focus ring is the shell's.
- Print button has a text label; the label sheet is a labelled region.
- No motion beyond the shell's existing transitions; reduced motion already zeroes them.
- Contrast: only existing `hc-*` tokens.

## Privacy

- An address is copied from HCA at sign-in (only with the scope on and `LOADOUT_PII_KEY` set), encrypted, held on the sign-in session, copied to an order when it is placed, and **deleted from the order in the same transaction that marks it Delivered or Cancelled**. Signing out or session expiry deletes the session's copy.
- Only the claiming fulfiller and owners can read it. Each read of an address is audited as "address viewed" with no address content.
- Addresses are never logged, never in audit `before/after`, never in search, never in the data export as anything but "held for order LO-1234 until delivery".

## Acceptance criteria

1. The list shows real database orders and Custom Orders, filters and search work through the address, and My queue shows only the viewer's open claims.
2. The order page shows the stage, steps, items, budget, buyer and history, and exactly one next-step sentence per viewer and stage, per the table.
3. Claim, Mark ordered (with the budget check), Flag, Approve over budget, Take over, Mark shipped, Mark delivered, Cancel and refund, and Correct shipment work and are audited.
4. The label page prints at A6 with the address, only for a claimer or owner with an address available; anyone else gets a 404, and both outcomes are audited.
5. The roster adds and removes fulfillers as data, shows in-queue and shipped counts, and links to each fulfiller's orders.
6. Address panel shows the right state in all five cases; no address appears for anyone else or after Delivered/Cancelled.
7. No pipeline bar, stats, leaderboard, funding disclosure, tickets or fixture data on the desk.
8. axe finds no serious or critical issue on the list, an order page and the roster at 375 and 1440 px; no sideways scroll at 375 px.

## Pre-flight

- Identity: reuses the locked staff language; no new token, font or colour. ✔
- Anti-slop: no KPI strip, no gradient, no nested cards, no equal-card grid; one table and one panel. ✔
- States: loading, empty, no database, stale, refusal, scope off, removed address, narrow screens covered. ✔
- Accessibility: landmarks, labels, text-not-colour, targets, focus, print. ✔
- Cognitive load: one sentence and one primary action per order view. ✔

## Build handoff

Built in this branch (Next.js App Router, server components and server actions). Implement exactly this spec with the existing `reviewer-dash/app/_ui` components and `hc-*` tokens; do not redesign or re-implement them.

## Banned buyer (added with the ban block)

An open order (shop or Custom Order) whose buyer is banned shows one callout under the tabs, above the order: danger tone, "This account is banned. Do not buy or send anything." Owners other than the buyer get one outline form below it (reason, confirm tick, "Allow sending anyway"); once allowed, the callout turns to warning tone and says so. Buying and sending are refused on the server until then. Existing `Callout`, `Field`, `Textarea`, `Checkbox` and `DeskForm` only.
