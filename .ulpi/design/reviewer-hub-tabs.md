# Reviewer site: hubs with tabs in the owner rail

**Status:** Scoped implementation brief, 21 Dec 2026.
**Owner decision:** the owner rail is too long, mostly from fulfilment pages; related pages share one link with tabs on each page (owner, 21 Dec 2026).
**Binds to:** [`DESIGN.md`](DESIGN.md), the [design system](../../docs/design/system/design-system.md), [reviewer-orchard-layout.md](reviewer-orchard-layout.md).
**Surfaces:** the owner rail, the top of every hub page.
**Skills:** the seven UI skills in `docs/development/ui-skills.md` were not available in the session that made this change, so none was loaded.

## Rules

- The owner rail: Overview, Review, Projects, Tickets, Fulfilment; People (Builders, Reviewers, Team & roles, Notify); Programme (Moderation, Community, Operations, Budget, Review settings). 14 links.
- A hub page shows the existing capsule tab strip (`hc-tabs hc-tabs-fill hc-tabs-wrap`) above its page head, one tab per page, the current one marked with `aria-current="page"`, the strip named after the hub. Each tab keeps its own address.
- Review settings keeps the strip its pages already draw; the layout adds none there.
- A viewer who sees one page of a hub gets a plain link and no strip.
- Search and the g shortcuts still reach every page; a tab's search row is grouped under its hub's name.

## States

| Surface | State | Shown |
| --- | --- | --- |
| Rail | on a tab page | the hub's link is lit |
| Tab strip | one page visible | not shown |

No new components beyond the strip's wrapper, and no new tokens, fonts, assets or motion.
