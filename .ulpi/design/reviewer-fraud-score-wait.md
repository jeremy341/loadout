# Ships waiting for a fraud score

A ship parked after its first-pass approval was on no list, so without a fraud score nobody could open or move it.

## Scope

- Spot check: a second card, "Waiting for a fraud score", under the queue. Shown only to integrity reviewers, final reviewers and owners, and only when it has ships.
- Ship page: the parked ship opens with its evidence, no verdict form, and the same "not found" rule as a ship in the second pass.
- Staff actions, owners only: "Move to Spot check without a fraud score", with a required reason and a confirm. The reason goes into the ship's notes.

## Rules

- Reuse the desk's Card, CardHeader, ReviewTable, Details, Textarea and ActionButton. No new colours, type or layout.
- Plain short English. No emoji. No em dashes.
- States covered: none waiting (no card), waiting, held (no move), own ship (no move), refused (existing notice line).
- Keyboard usable and passes axe.
