# Reviewer desk: people and moderation pages (v2)

Skills loaded for this change: `frontend-design`, `design-taste-frontend`, `frontend-design-ui-ux`. The other four named in `docs/development/ui-skills.md` do not apply: no motion, SVG or sprite work is added.

Binds to the locked identity in `.ulpi/design/DESIGN.md` and `.ulpi/design/reviewer-egg-restyle.md` (quiet egg-style reviewer desk, Pixl layout). No paper look, no `--pf-*` tokens. Every value below uses the existing `hc-*` classes and `reviewer-dash/app/_ui/ui.tsx` primitives.

## Design read

Reading this as: staff admin pages for the owner, with a quiet, dense, trust-first language, leaning toward the existing reviewer desk components. Dials: variance 2, motion 1, density 5. This is a dashboard surface, so `design-taste-frontend` marketing rules (hero, bento, marquee) are out of scope; its copy audit, state coverage, contrast and no-em-dash rules still apply.

The change is mostly honesty and wiring, not new visual language. Nothing new is drawn. The one memorable thing is that a link from any moderation row now lands on a real builder page.

## Scope

1. Builder pages resolve a real account (list and detail) and still resolve sample builders.
2. One shared sample notice beside every team and role edit control.
3. One team log (on Team and roles), and one Reviewer pay card (on `/review/pay`).
4. `/superadmin` gets the desk gate the route matrix documents.
5. Wording: one set of role labels on the people pages.

## Flows and states

### Builder detail (`/players/[id]`)
- Entry: any row link from Bans, Violations, Reports, Ideas, Orders, Projects, the review audit and the team pages. The id is a sample id (`u-handle`), a person id, or a handle.
- Resolution order: sample builder, else the account whose id or handle matches, else a plain 404.
- Account (live) builder:
  - Header: display name, ban badge as today.
  - Stats: Ore, approved hours and Projects come from the person's ships on the desk. Drafts are not on the desk and are not counted. Violations and Reports come from the database.
  - Moderate card: warn, propose ban, lift, notify. Unchanged, they already write to the database.
  - Builder info: read only for an account (name and email come from the account, not from this site). The edit form stays for sample builders.
  - Act as: unchanged, `impersonatePlayer` already looks the person up by id or handle.
  - Danger zone: sample builders keep the form that says nothing is erased. An account shows one line: erasing an account is not available from this site yet.
- Empty: "No projects yet", "Clean record", "Never banned" as today.
- Error: unknown id is a 404, as before.

### Builders list (`/players`)
- Sample builders as today. When a database is configured, accounts are appended (newest first, 300 at most). Search covers both.
- When both kinds are present, a small "Sample" badge marks the sample rows so nobody mistakes a fixture for an account.
- Mass action is unchanged. It already writes to the database for an account id.

### Team notice
- One sentence under the card title or above the table, always visible, never in a tooltip, never colour only: **Sample data.** The roster and the team log reset when the server restarts. A role change is also saved to the account when the handle matches one.
- Component: `TeamDataNote` (wraps the existing `DataNote`). Used on Team and roles (each of the five role cards), Reviewers (add card), and the reviewer settings card. Tickets and Fulfilment use the same component from their own files.

### Duplicates
- Team log: the table lives on Team and roles only. Reviewers shows a one-line link to it.
- Reviewer pay: removed from Team and roles; a single link row points to `/review/pay`.

### Superadmin
- Order of refusals is unchanged and none of them gets a new answer: switch off, 404; no role, 404; then the desk gate; then the owner-or-admin-grant check.

## Responsive and accessibility

- 1440: unchanged two column grids. 390: cards stack, the note wraps, the table keeps its own horizontal scroll (`hc-table-wrap`).
- The note is a `<p>` with a bold lead word, 4.5:1 text on the existing `rv-data-scope` background.
- Link rows are real links with visible focus from the existing `TextLink`.
- No new colour, font, breakpoint or radius, so `bun run design-debt` cannot rise.

## Acceptance

- A ban, violation, report or order link for a real person opens a builder page, not a 404.
- A sample builder id still opens its sample page. A made-up id is still a 404.
- A role with no access still gets a plain 404 on every page here. No role gains access. No owner is ever written to the database.
- The sample notice shows next to the edit controls on Team and roles and Reviewers.
- Team log once. Reviewer pay card only on `/review/pay`, with a link from Team and roles.
- `/superadmin` calls `requirePage("reviewer")` and the matrix and gate tests pass.

## Build handoff

Target: the implementing engineer. Implement exactly this spec. Reuse `DataNote`, `Callout`, `Card`, `TextLink`; do not redesign them.
