# Sign-in screen and sponsor login

Scope: `/dashboard/sign-in` (`app/(platform)/dashboard/sign-in/page.tsx`, `app/_components/platform/SignInFrame.tsx`, `signin.css`), the sponsor route `app/api/auth/sponsor/route.ts`, and `lib/platform/sponsor-*.ts`. Written 20 Dec 2026, owner request.

## Problem

The sign-in screen is a small bare card: a logo, a title, one line and one field. It does not say what LOADOUT is, and there is no way in for sponsors, who do not have a Hack Club account.

## Decisions (owner, 20 Dec 2026)

- Sponsors sign in with one shared password and get a private guest account. It is a real `Person` with the `sponsor` role, so it sees what any participant sees. The guest may write, but the account, its session and everything it wrote are deleted 20 minutes after sign-in (owner, 20 Dec 2026: "make it write but everything he writes gets deleted after 20 mins").
- The password is one environment variable, `LOADOUT_SPONSOR_PASSWORD`. Unset or shorter than 12 characters, the Sponsor tab is not shown and the route refuses.
- The two ways in are two tabs on one card: Participant and Sponsor.

## Design

- One paper sheet, a little wider, with the L mark and wordmark larger. Under the heading a two-segment control (links, so it works without scripts): Participant | Sponsor. The current one has `aria-current="page"` and the accent fill.
- Participant tab: as before (access password if the gate is on, then Hack Club Auth).
- Sponsor tab: title "Sponsor login", one line ("A read-only look at LOADOUT. No Hack Club account needed."), one password field, one button "Continue as sponsor".
- Under the card, a quiet link back to the homepage and one to the docs.
- No new decoration beyond the existing paper sheet and backdrop.

## Rules for the guest account

- One new guest account per sign-in (`sponsor-<random>@guest.loadout.invalid`), so sponsors never see each other's work. The session lasts 20 minutes, the same as the account.
- Deleting the `Person` cascades to everything the guest owns. The `sponsor-cleanup` job (every five minutes) and every sponsor sign-in delete guests past 20 minutes, so the work is gone 20 to 25 minutes after sign-in. Only accounts with the `sponsor` role and the reserved address are ever touched.
- What a guest writes (projects and their journals, idea posts, profile) is seen by that guest only, not by participants or other guests. Staff pages still list it.
- Writes are opt-in. `requireSandboxViewer` admits a guest for: create, edit and delete its own projects; its own journal entries; bookmarks; its own profile, pins and links; an idea post; shop saves; marking notifications read. Every other write keeps `requireWritableViewer`, which refuses a guest: orders and custom orders, shipping a project for review, RSVPs and forms, comments, kudos, follows, blocks, collaborator invites, votes, expeditions, Hackatime and code-host links, settings, data export.
- Why those are closed: they reach real people (notifications, the review queue), real money or stock (Ore, orders), or outside services. They also keep the database rows that block deleting a person (ledger, orders, requisitions) from ever existing for a guest.
- A guest counts as eligible without a Hack Club identity or pilot-cohort entry (`eligibility-gate.ts`).
- No staff access: the role grants none, so the reviewer site stays a 404.
- The sponsor password also unlocks the shared platform gate when the gate is on. That unlock ends with the guest account (20 minutes), enforced on the server; a longer unlock the visitor already holds is kept.
- Rate limited per IP like the access-password route; a wrong password gives one generic message.

## States

Idle, wrong password (error on the field), throttled, sponsor login off (tab hidden; direct visit shows the Participant tab), already signed in (redirect to the dashboard, as now).

## Responsive and accessibility

Card full width under 560px. Tabs are 44px tall links in a labelled `nav`. Field has a label and autocomplete off. Forced colours: the current tab keeps a border.

## Acceptance

Unit tests for the password check, the role switch and `canWriteAsViewer`; route tested with a real request; screenshots at 1440 and 390 in both themes; `bun run design-debt` does not rise.
