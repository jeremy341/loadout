# LOADOUT design brief entrypoint

The canonical visual rules are in [the LOADOUT design system](../../docs/design/system/design-system.md). This file is the tool-compatible entrypoint for new UI briefs. It does not repeat tokens or sizes: those live in the design system and in the code.

## Current owners

- Public homepage composition and copy scope: the public roadmap, [`plans/ROADMAP.md`](../../plans/ROADMAP.md). The full plans are kept internal, outside the public repository.
- Docs surface and publishing: [Docs architecture](../../docs/development/ARCHITECTURE.md) and [content authoring](../../docs/development/content-authoring.md).
- Program facts: the public roadmap, [`plans/ROADMAP.md`](../../plans/ROADMAP.md), which says what is built, planned and open. The full plans are kept internal.

## Design read

An industrial field manual for young technical builders: engineering paper, measured rulers, depth markers, pixel display type, and one accent per theme.

## Direction

Committed direction: industrial and signage. The engineering-paper canvas, the rules, the technical labels and one accent make the subject legible without borrowing a game world or a generic SaaS style.

## Counterfactual test

The identity depends on the field-manual concept, the pixel display type, the Ore currency icon and the Digital and Physical Loadout loop. If a screen could belong to any tech programme, it has failed.

## Brief rules

- Each brief states its surface, status, components, interaction, responsive behaviour and accessibility constraints.
- A brief is a record. Only the design system and the code are current. An implemented or superseded brief does not authorize a repeat change.
- New briefs go in `.ulpi/design/` and are listed in that folder's README.

## Product truth to keep in every brief

- The four lifetime tracks are Tools, Systems, Compute and Hardware.
- Research Mode is a modifier, not a fifth track.
- Ore is global and spendable. Track XP is separate.
- Shipped work grows the Digital Loadout. Rewards upgrade the Physical Loadout.

## Named anti-slop bans

A direction fails if it uses any of these without a brief-backed reason: purple or blue glow or gradients as decoration; gradient text; glassmorphism; soft, oversized SaaS panels; generic stock or AI "industrial" art; fake dashboards; repeated equal-card grids; cards nested inside cards; and decorative bolts or rivets on every surface.

The beige paper is the light theme's identity, not a generic cream. A beige that is not the design system's paper fails.

## Register

Brand. The composition is bespoke. Use semantic HTML and native controls.

## Voice

See the design system.
