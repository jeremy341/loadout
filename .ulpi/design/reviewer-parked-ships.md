# Reviewer desk: ships parked for a fraud score

Scope: the Spot check tab and the single ship screen of the reviewer desk. A software ship that passed its first pass waits at
`fraud-review` until Telescreen returns a score. It was missing from every desk list. No new routes, colours, components or
motion; the existing `Card`, `CardHeader`, `ReviewTable`, `StatusBadge` and `Callout` are used as they are.

## Behaviour

1. Spot check shows a second list, "Waiting for a fraud score", under the queue, only when a ship is parked.
2. A parked ship carries the existing "Fraud review" status badge. Its ship screen opens to the same people as a second-pass
   ship and says that it passed the first review, waits for Telescreen and keeps its Ore pending.
3. The existing actions work on a parked ship: unship, hold and release, note, re-run the evidence and remove
   first-pass pay.

## Accessibility

The list is a titled card with a table, the same as the queue above it. State is text, never colour alone.
