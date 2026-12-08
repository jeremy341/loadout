# Custom Orders

**Status:** Scoped implementation brief for the feature request. The current design system remains the visual authority.
**Binds to:** [Design entrypoint](DESIGN.md), [design system](../../docs/design/system/design-system.md), [Field Zine theme](../../docs/design/system/ui-theme.md), and [Custom Orders Docs](../../content/docs/custom-orders.md).
**Surface:** Participant `/dashboard/custom-orders` and `/dashboard/custom-orders/[id]`; reviewer `/custom-orders` and `/custom-orders/[id]`.
**Audience:** Signed-in builders and authorized reviewers/owners.

## Design read

Keep the participant flow in the Field Zine paper sheets and the staff flow in the existing reviewer desk. The request is a technical procurement review with a clear record of what was requested, quoted, and accepted. It is not a new visual identity.

## Direction and system

- Participant surface: existing Field Zine, shared platform controls, and `--pf-*` tokens.
- Reviewer surface: existing industrial reviewer dashboard, `hc-*` controls, tables, and theme.
- No new colour, type, spacing, icon, sprite, or animation system. No decorative dashboard charts.
- Design anchor: the same request and its successive quote versions remain readable as a compact paper trail.

## Flow and states

1. With `LOADOUT_CUSTOM_ORDERS_ENABLED` unset or off, the participant page says: **“Custom Orders open after the first run.”** Existing requests remain visible.
2. With the flag on, the request form asks for item name, HTTPS supplier link, key specifications, technical use, optional project link, and country.
3. Submission requires at least one approved project. The unsettled level/tier requirement is visibly provisional and is not enforced while its configuration is unset.
4. The builder's list and detail pages show submitted, changes requested, quoted, accepted, staff declined, and builder declined states. A changes-requested request can be edited and resubmitted.
5. Reviewer list and detail pages show the request, country, project link, supplier, review notes, quote versions, and status history. Reviewers can issue a quote, decline with a reason, or ask for changes.
6. A quote shows its exact item, staff-entered base Ore, discount explanation, Requisition eligibility, delivery terms, and the final amount. Earlier versions remain read-only. A response for an older version is rejected.
7. The builder can accept or decline the current quote. Acceptance shows the amount and any eligible single Requisition before confirmation. Acceptance debits confirmed Ore once; declining creates no debit.
8. Each workflow stage uses the existing participant notification inbox. Slack notifications, if enabled, are queued through the existing outbox switch.

## Components and states

- Participant page header; default-off callout; one-column request form; request list; request detail sheet; quote history; accepted-cost summary.
- Reviewer worklist; detail record; status history; quote editor; decline and changes-requested forms.
- Cover loading, empty, ineligible, validation error, stale quote, insufficient balance, database failure, and success states in plain text.
- Do not display sample balances, sample prices, stock, delivery promises, or final eligibility thresholds.
- The application records a staging workflow only. Accepting a quote debits the staged Ore ledger; it does not place an external supplier order or guarantee delivery.

## Responsive and accessibility constraints

- Keep each participant form one column and at `--pf-narrow`; controls wrap without page-level horizontal scrolling at 320px and 200% reading size.
- Reviewer tables may scroll inside their own region on narrow screens; the page itself must not overflow horizontally.
- Preserve semantic headings, visible labels, native form controls, shared focus rings, keyboard order, and inline errors.
- Status and eligibility are words, not colour alone. Notifications and action results use the existing status/alert patterns.
- Add no motion. Existing shared control feedback must honor reduced motion and forced-colour settings.

## Acceptance

- Feature flag defaults off and the closed message matches the Docs timing.
- Only a signed-in participant can create, view, or respond to their own request.
- Reviewer and owner access is checked on every reviewer page and action; every staff decision is audited.
- Quote versions are immutable, stale responses are rejected, and an accepted version is recorded exactly once with its ledger debit.
- Every workflow stage creates a participant notification; optional Slack alerts go only through the existing outbox switch.
- The documented states work at phone and desktop widths with keyboard and assistive technology.
