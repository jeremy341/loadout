# Reviewer desk: owner fulfilment of own orders

**Status:** scoped implementation brief, 9 Dec 2026. Binds to [the Pixl reviewer design](reviewer-pixl-port.md) and [the fulfilment brief](fulfilment-desk.md), which now owns the desk. This changes one permission and the copy that describes it; it does not restyle the desk.

## Design read

Keep the existing Pixl-style staff desk. Make the owner exception legible in the sentence and use the same claim, pack, ship, grant and delivery controls already used for other orders.

## Scope and approach

- An owner may fulfil an order they placed, subject to the existing fulfiller registration, order state, claim, budget and validation rules.
- A non-owner fulfiller still cannot fulfil their own order.
- Use the existing role-aware checks and server actions. Do not infer the role from form data.
- Keep cancellation and refund, flags, shipment edits, reviews, Ore adjustments and other own-record checks unchanged. An owner receives no fulfiller payout for their own order; payout rates and settlement for other orders stay unchanged.
- Alternatives considered: removing every own-record check would also weaken unrelated safeguards; changing only visible copy would leave the server refusing the owner. The selected approach changes only the owner predicate on the fulfilment path and its matching desk presentation.

## Flow and states

- **New own order:** the owner sees the ordinary Claim order or Claim grant action. A non-owner fulfiller sees a short explanation that an owner can fulfil it.
- **Claimed own order:** the owner who holds the claim sees the existing pack or send-grant action. Other fulfillers cannot act on it.
- **Packed own order:** the owner who holds the claim sees the existing ship action. Other fulfillers cannot act on it.
- **Shipped own order:** the existing owner-only delivery action remains available to the owner; no fulfiller payout is credited for their own order.
- **Closed, flagged or invalid state:** existing status, claim, budget and validation feedback remains in force.

## Components and responsive behavior

- Update the Fulfillers panel and Fulfillment page descriptions; keep the existing typography, controls, spacing and layout.
- Keep native forms and buttons, existing pending labels, and the same order cards. Add no new interaction or motion.
- At 375 px, copy wraps in the existing content width and actions retain their current wrapping behavior. At desktop, the same text stays in the current panel.

## Accessibility

- Permission is stated in text, not color or icon alone.
- Existing buttons remain keyboard-operable with their current accessible names and focus behavior.
- Do not add ARIA or change focus order for a copy and permission-state update.

## Acceptance

1. A verified owner can claim and fulfil their own eligible order through the existing stages.
2. A non-owner is still refused for their own order in the pure rule, data path and desk action model.
3. Other own-record safeguards, including the refusal to pay someone for their own order, remain in force; normal payout behavior is unchanged.
4. Existing layout remains intact at desktop and 375 px; no horizontal page overflow or accessibility regression is introduced.
