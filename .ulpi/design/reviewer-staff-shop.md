# Reviewer site: the real shop for owners

**Status:** Scoped implementation brief, 21 Dec 2026. The layout rules below are replaced by [shop-admin-cleanup.md](shop-admin-cleanup.md): one searchable Shop list, with `/shop-detail` redirecting to it.
**Owner decision:** the staff Shop and Item details pages change the real catalogue, not a sample copy (owner, 21 Dec 2026).
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [reviewer-orchard-layout.md](reviewer-orchard-layout.md).
**Surfaces:** `/shop` and `/shop-detail` on the reviewer site, when a database is configured.
**Skills:** the seven UI skills in `docs/development/ui-skills.md` were not available in the session that made this change, so none was loaded.

## Rules

- Shop: one table, Item (name, kind badge, Limited and Hidden badges), Price in Ore, Units left (a number box and Save per option) and Shown (Show or Hide). An "Item details" button in the header. One line under the title says what is changed here and what comes from the catalogue file.
- Item details: one card per item with the base price, the price source link and an alternate link, and Save. An item priced by hand shows "Price set by hand on" and the date. Search and pagination as before.
- Each change shows the page's success or error flash.

## States

| Surface | State | Shown |
| --- | --- | --- |
| Shop | not seeded | "The shop is not seeded yet" empty state |
| Units left | no stock row | "No stock row: run the shop seed." |
| Units left | stock moved since the page loaded | Error flash: "The units left changed while this page was open: there are N now. Check the number and save again." Nothing is written, and the box shows N. |
| Item details | nothing matches | "Nothing matches that search." |

No new components, tokens, fonts, assets or motion: the table, badges, inputs, buttons and flashes are the existing ones. Each stock box has a label naming the item and option.
