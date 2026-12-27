# Review queue filters and closing waiting Custom Orders

**Status:** brief for 26 Dec 2026. Not reviewed by the owner yet. Staging only.

Binds to: [the design system](../../docs/design/system/design-system.md) via [`DESIGN.md`](DESIGN.md), and [`fulfilment-desk.md`](fulfilment-desk.md).

## Scope

- Review queue, Spot check and Proposed bans: Project type, Sort by wait and Integrity use the order list's filter menus (`FilterPanel.tsx`) in place of native selects. Same address parameters. The button beside the search box reads **Search**; each menu has its own **Apply**.
- Inside a card the menu button gets a hairline edge, and the card stops clipping while a menu is open.
- Custom Order page: an owner can decline a request that is waiting on the builder (changes requested or quoted), using the existing decline form. A declined request's quote no longer invites acceptance.

No new token, colour, font or motion.
