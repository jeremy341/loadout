# Page tops, paper v2: spec for the projects, profile and tool pages

Status: working spec for the PROJECTS, PROFILE AND PAGE TOPS stream. Binds to `.ulpi/design/paper-platform-v2.md`. No copy, routes,
ledger amounts, ordering rules or server behaviour change here.

## Design read

Reading this as: a participant's own working pages (projects, one project, profile, ledger, orders, notifications) for a teenage
builder on a laptop or a phone, with a cut-paper language that must read as one system. The bet: every page opens with the same
order (one heading, one line of copy, one row of tabs or a toolbar, then content), and the paper sheets carry the content without
boxed filter panels.

Direction: keep the cut-paper sheets and the card look the owner likes. Remove stacked boxes at the top of each page. One rail under
the tabs, not a box around them. Counts are figures after a space, as in the kit.

## The rule for every page top

1. One `h1` (PageHeader). One `lead` line at most about 90 characters. No second heading that repeats the page name.
2. Tabs or the toolbar come next: the kit `Tabs` (the paper rail) where a page has sections, a slim toolbar where it only has a
   filter. No panel or box around either.
3. Content follows after `space-5` (24px), once: a grid gap and a margin never stack. Sheets sit on `space-5` between them.
4. Counts use the kit `count` prop (`.ui-tab-count`, space before the figure). Profile and project tabs keep plain labels.
5. Phone (390px): no horizontal page scroll. Tab strips scroll inside themselves on one line. Targets are at least 44px tall.
6. Reduced motion: the top has no motion of its own.

## Per page

### Projects (`projects/(list)`)
- Order: heading "Projects", lead "Every project you have started, newest first.", invites (only when present), grid, pager.
- No stage tabs or filters (owner, 5 December 2026).
- The card (`ProjectsGridCard`) and the cover are unchanged.

### One project (`projects/[id]`)
- Order: back link, the created notice (only after create), heading and meta, description, cover in the side column, then the
  progress and next-step sheet, then the tabs. The Journal and Ship panels are owned by others and are not touched.
- The next-step sheet gets a clear gap before the tabs (`space-5`). Project tabs keep their plain names (the e2e tab name is exact).

### Profile (`profile/**`)
- Order: back link, identity sheet, view tabs (`Overview`, `Projects`, `Activity`, `Toolbelt`, plain names), view panel.
- 24px above and below the view tabs. The empty "Profile saved." line takes no row.
- Phone: the picture stands beside the handle (a long handle moves under it), the two actions share a row where they fit, and the
  four view tabs fit at 390px. Narrower screens scroll the strip.
- Section headings inside a view stay visible; they carry the counts.

### Ledger, Orders, Notifications
- Ledger: heading, lead, balance sheet, then the entries sheet with its one heading ("Entries") and the kind filter as the toolbar,
  a `PaperSelect` labelled "Show".
- Orders: heading, lead, then the kit tabs (`Orders` and `Wishlist`) with counts as the kit `count` prop, then the content.
- Notifications: heading, lead, then the list ("All", or the "Nothing yet" panel, both at heading level 2) and the preferences
  section ("Tell me when"). No new tabs: the page has no separate views.

## Repeated destinations (report only, no change)

- Orders is in the sidebar and the account menu; Ledger is on the Ore chip and in the menu; Notifications is on the bell and in
  the menu.
- A builder's own projects show on `/dashboard/projects` and on the profile Projects view, with two different cards.
- `/dashboard/builders/[handle]` redirects your own handle to `/dashboard/profile`, and the old Expeditions and Community
  suggestion addresses redirect, so none of those is a second page.

## Accessibility

- One h1 per page. Tabs are links (`aria-current="page"`) on the server pages and a tablist only where state is kept in the page.
- Focus rings stay the global rule. Targets 44px minimum on the phone.
- Nothing animates on these pages.

## Acceptance

- `bun run design-debt` counts do not rise against `apps/landing/design-debt-baseline.json`.
- No raw colour, stray font or off-list breakpoint added. Only tokens.
- Specs: `lib/platform/{projects,profile,ledger,orders,notifications}*.test.ts` and the `ledger`, `profile` and `projects` page
  specs. e2e selectors updated only where a change breaks them.
