# Moving a ship on without a fraud score

The list of parked ships and their ship page are in [reviewer-parked-ships.md](reviewer-parked-ships.md). This brief adds the way out for a ship the fraud service will never score.

## Scope

- Staff actions, owners only: "Move to Spot check without a fraud score", with a required reason and a confirm. The reason goes into the ship's notes.
- While `LOADOUT_APPROVE_WITHOUT_FRAUD_SCORE` is on and Telescreen is off, the button on the review tab replaces this one ([open-review-findings.md](open-review-findings.md)), so a ship never shows two.
- The parked ship's closed panel says that an owner can move it on from Actions.

## Rules

- Reuse the desk's Details, Textarea and ActionButton. No new colours, type or layout.
- Plain short English. No emoji. No em dashes.
- States covered: waiting, held (no move), own ship (no move), refused (existing notice line).
- Keyboard usable and passes axe.
