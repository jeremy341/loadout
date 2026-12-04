# Ideas board refresh

Date: 29 Nov 2026. Scope: `/dashboard/ideas` and `/dashboard/ideas/[id]`, including their existing server actions and page components. Binds to `.ulpi/design/DESIGN.md`, `docs/design/system/design-system.md`, and `.ulpi/design/workbench-discover.md`.

## Design read

The Ideas board is a working list of real collaboration requests for builders. Keep the quiet field-manual workbench identity and make each idea easy to scan, compare, vote on, and open. The signature is a compact vote rail beside a ruled idea row: score and vote breakdown stay visible while the title, status, author, date, and next action form a clear reading path.

This is a page-level redesign inside an established product world. Use the existing `components/ui` primitives and `--pf-*` tokens only. Keep square surfaces and dividers, the current theme tokens, and the current heading/type roles. No new palette, font, card system, icon set, or decorative texture. Pixl is not used as a reference for this participant page.

## Flows

1. **Browse ideas:** open the Ideas tab under Explore; choose Open, Taken, or Closed; search title and body; sort by Top, New, or Controversial; scan matching rows; clear search or status filters when no results match.
2. **Vote:** on another builder's idea, choose Up or Down. The pressed state and score update immediately, then reconcile to server totals. Choosing the active direction removes the vote; choosing the other direction changes it. A refused write restores the previous totals and announces an error. Authors see totals but cannot vote on their own ideas.
3. **Open and apply:** open a row to read the full request, vote, and apply while it is open. The author sees pending applications and can accept/decline them or change the idea status.
4. **Share an idea:** open the existing composer, enter a short title and a clear request for help, review character guidance, and submit. Validation and rate-limit errors stay with the form; success links to the new idea.

## Page structure and components

- `PageHeader` leads with one sentence and the page's one primary action, Share an idea. Keep the Builders/Ideas link tabs immediately below the header.
- A single search/filter toolbar contains a labelled search field and Search action, status links, and sort links. URL parameters own the selected state so links can be shared and browser history works.
- A live result-count sentence separates the toolbar from a flat list. Do not wrap each row in a card.
- Each list row has a vote rail and a main text column. The main column orders title, readable excerpt, then author/date/`Status`; an Apply action appears only for another builder's open idea.
- The detail page keeps a Back to Ideas link, the full title/body and status metadata, the same vote control with up/down totals, and separate applications/status controls where permitted.
- The composer and application forms use `Field`, `Input`, `Textarea`, `Button`, `Callout`, and existing form state. Loading uses `Skeleton`; page failures use `Callout` and a retry action; empty status and no-match views use `EmptyState`.

## States and edge cases

| Surface | Required states |
| --- | --- |
| Board | Open/Taken/Closed results; query match; no ideas; no matches with a clear-filters action; loading rows; recoverable read error with retry; unknown query/status/sort falls back safely. |
| Vote | No vote; Up pressed; Down pressed; pending action; authoritative success totals; failed write rollback with announced message; own idea totals without vote controls; missing, blocked, banned, or self-vote refusal; rate limit. |
| Share | Closed trigger; open form; title/body guidance and native length constraints; pending submit; field/server refusal; success with link; account open-idea limit. |
| Detail/application | Full text, missing/hidden idea 404, own idea, open application, already applied, closed/taken idea, pending decision, and server refusal. |

Search and sort apply to the URL before results render. Voting is authenticated by the server action, uses the existing one-row-per-person/idea key, rejects self-votes, rate-limits add/change/remove, and returns the saved vote totals for optimistic reconciliation. Score is up votes minus down votes. Controversial orders by vote count, then the smallest absolute score, then recency.

## Responsive and accessibility

- At 320px and 390px, stack the toolbar groups, allow status/sort links to wrap, and collapse each row to a narrow vote rail plus a min-width-zero text column. Do not create horizontal page scroll.
- At 700px and wider, keep the search and two link groups in a single wrapping toolbar; keep row text and the vote rail aligned. At 1440px, keep the list at a readable measure rather than stretching across the shell.
- Use one h1 and ordered headings. Filters remain named navigation/link groups; search has a visible label. Status is expressed in words through `Status`.
- Up/Down are native buttons with 44px targets, an idea-specific accessible name, and `aria-pressed`. The score and up/down tally are exposed in one polite live region. Pending buttons are disabled to prevent duplicate requests. Keyboard operation follows normal Tab/Enter/Space behavior and the shared visible focus rule.
- Form fields retain `Field` label/hint/error wiring. Server refusals use a live error `Callout`; success uses a status message. The share/apply trigger exposes its expanded state and controls its form. Honor reduced motion; do not add decorative motion.
- Automated axe coverage: board and detail at 390px and 1440px, in dark and light themes. Also check that each page has no horizontal overflow at 320px and 390px.

## Design preflight

- Identity lock: inherit the registered workbench system; page styles use its tokens and primitives only.
- Anti-slop: a ruled list and one toolbar, with no card grid, decorative marks, unsupported figures, or new visual vocabulary.
- State coverage: browse, empty, no match, loading, error, pending, success, refused write, own idea, and limit states are specified.
- Accessibility: named filter/search controls, native buttons and form fields, visible focus from the shared rule, 44px vote targets, pressed state, live totals, and reduced-motion behavior are specified.
- Composition: header/action, filter toolbar, list, and detail/application sections use distinct page structures without nested cards.
- Self-critique (specification, not rendered implementation): distinctiveness 3, hierarchy 4, system consistency 4, accessibility 4, state coverage 4, copy 3, restraint 4, motion 4; total 30/32. No axis is 2 or lower. Rendered acceptance remains pending implementation and automated checks.
- Revision gate: no low-scoring axis requires a design change. Implementation acceptance remains the source of truth for the built result.

## Build handoff and acceptance

Implement in the existing Next App Router, server actions, Prisma data layer, and `components/ui` system. Do not add dependencies or change global design tokens. Do not add a vote migration unless current schema inspection proves the existing vote model/key is missing.

- [ ] Board layout makes the header, primary action, filter/sort/search row, status, score, and row actions scannable.
- [ ] Search and Top/New/Controversial sorts work from URL state; unknown values fall back safely.
- [ ] Votes can be added, changed, and removed, are forbidden on the author's own idea, are rate-limited, and reconcile optimistic counts from server truth.
- [ ] List and detail vote controls expose `aria-pressed`, a live score/tally, clear accessible names, and 44px targets.
- [ ] Share, apply, error, empty, loading, and page-error states remain usable and honest.
- [ ] Dark/light themes and 320/390/1440 layouts work without horizontal overflow.
- [ ] Focused unit tests and Playwright voting/axe tests pass; requested typecheck, lint, and design-debt commands are run and reported.
