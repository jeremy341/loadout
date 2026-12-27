# Staff panels clean-up

Scope: every staff panel except the review queue, ship page, fulfilment, orders, custom orders and the shop admin.
Visual rules stay with `docs/design/system/design-system.md`. No new tokens, colours, motion or art.

## Flow

- The Overview starts with **Waiting for you**: open reports, proposed bans, open tickets and form submissions, each a link. The rail
  shows the same counts, on the hub that holds the page. Both come from `reviewer-dash/lib/waiting.ts`.
- A page shows what exists first. Create forms (news, events, community goals, team adds) sit in a `Details` disclosure, open when the
  list is empty or the last try was refused.
- The Builders mass action appears once a row is ticked and shows only the fields the picked action reads.
- A report links its item (for people who can open the project page), takes a note with the decision, and prefills the warning with
  the report's rule and a message that never quotes the reporter.

## States and words

- A control that messages a builder says so beside it. A staff-only note says it is not sent.
- Every action that can be refused answers on the page with the reason, not an error page.
- A count that cannot be read is left out; it is never shown as zero or "all clear".

## Responsive and accessibility

- Existing components only: `Details`, `LinkTabs`, `ListPager`, `PaginatedTable`, stacked tables on phones.
- New fields have a visible label or an `aria-label`. Disclosures are native `details`, so keyboard and screen readers work unchanged.
- The mass action uses CSS `:has`; hidden fields are `display: none`, so they leave the tab order.

## Acceptance

- Each role sees only links and counts for pages it can open.
- Adding staff by handle or Slack ID ignores case and explains an unknown name.
- Builder pages list drafts and joined projects.
