# Open review findings: interface changes

**Status:** scoped implementation brief, 25 Dec 2026.
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), the [Field Zine theme](../../docs/design/system/ui-theme.md) and [`projects.md`](projects.md).
**Surfaces:** the reviewer desk's ship page and Spot check; the participant project page; the public project page; the hardware funding card.

## Design read

Small truth fixes on surfaces that already exist. No new tokens, type, colour, icon, asset or motion: each surface uses its own components (the desk's Callout and buttons, the participant panels). The counterfactual test does not apply to a change that adds no look of its own.

## Reviewer desk: a ship with no fraud score

Shown only while `LOADOUT_APPROVE_WITHOUT_FRAUD_SCORE` is `on` and Telescreen is not configured, or for a ship already moved on that way.

1. A parked software ship says Telescreen is not set up and no score will come. An owner or a final reviewer gets one button, "Continue without a fraud score", with a confirmation that names what it records.
2. From then on the ship's review tab opens with a warning: no fraud score was run. The review history repeats it on the verdict.
3. Spot check titles its parked list "Parked with no fraud score".

States: not allowed (no button, the action refuses), held (no verdict and no button), hardware (never parked, says nothing), scored (says nothing). With the switch off this button is hidden, and only an owner can move a ship on, from Actions and with a reason ([reviewer-fraud-score-wait.md](reviewer-fraud-score-wait.md)). The button is a native form submit with a visible focus ring; the warning is text, never colour alone.
