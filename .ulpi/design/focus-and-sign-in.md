# Focus tasks and sign-in

**Status:** record of the focus pages and the sign-in gate as they are built on this base, written from the code on 15 Dec 2026. It replaces the focus, wizard, ship, journal and sign-in briefs of Nov and Dec 2026 (see the index in [README.md](README.md)). Where a dated brief and the code disagree, the code wins. Items the owner has not settled are marked **[owner: confirm]**. The tokens and the rules for the platform stay with [platform-shell.md](platform-shell.md), [DESIGN.md](DESIGN.md) and `docs/design/system/ui-theme.md`.

**Surface:** the focus route group `apps/landing/app/(platform)/dashboard/(focus)/`, the sign-in page `apps/landing/app/(platform)/dashboard/sign-in/page.tsx`, `SignInFrame.tsx`, and the task components in `apps/landing/app/_components/platform/` (`NewProjectWizard.tsx`, `ShipPanel.tsx`, `JournalWriter.tsx`, `wizard*.css`, `ship.css`, `journal-writer.css`, `signin.css`). Not the project page, the Projects list or the Explore pages.

**Guards:** `e2e/wizard.spec.ts`, `e2e/sign-in.spec.ts`, `e2e/ship.spec.ts`, `e2e/journal-writer.spec.ts` (where they exist), `lib/platform/nav.test.ts` (`isBarePath`), `bun run design-debt`.

## Design read

A commitment task is one thing at a time. The page has a way back, one primary action, and errors next to the field they belong to. Nothing decorates the task. The focus pages are paper sheets on the focus frame, with the LOADOUT grid and grain, and no sidebar or top bar.

## Which pages are focus pages

`isBarePath` in `lib/platform/nav.ts` lists these addresses. `PlatformFrame.tsx` uses it to pick the focus frame.

| Page | Address |
| --- | --- |
| New project wizard | `/dashboard/projects/new` |
| Ship submission | `/dashboard/projects/[id]/ship` |
| Journal, new entry | `/dashboard/projects/[id]/journal/new` |
| Journal, edit entry | `/dashboard/projects/[id]/journal/[entryId]/edit` |
| Sign-in | `/dashboard/sign-in` |
| Participant form | `/form/[key]` (see [platform-shell.md](platform-shell.md)) |

Every old address still resolves. The Ship tab on the project page is an entry that links to the focus page (`ShipTabEntry.tsx`).

## Focus frame and the signed-out gate

- The focus frame has no sidebar and no top bar. It has the LOADOUT grid, the grain, and one centred column. A Display button sits in a short row above the column, and it opens the accessibility dialog. The impersonation banner stays visible (see [platform-shell.md](platform-shell.md)).
- A signed-out visitor on a focus page sees a gate: the `PageHeader` "Sign in to continue", the lead "The participant platform uses your Hack Club account.", and one primary "Go to sign-in" button (`(focus)/layout.tsx`).
- Not-found pages for focus addresses: `(focus)/not-found.tsx` (see [platform-shell.md](platform-shell.md)).

## New project wizard

The wizard has one job: make a project with a kind, a track, an idea, a name and optional links.

- **First run** (nothing remembered): six steps in order: kind, track, idea, name, links, review. The column is 880px wide. A Close control is always there. A chosen tile shows its choice by its border, a filled marker and the radio itself. There is no entrance sweep, no lock-in animation and no hover lift on the choice tiles. Software adds a Track step after the kind; Hardware skips it.
- **Repeat run** (a kind and track are remembered in the browser): one compact page, in the same order top to bottom: kind and track (the remembered ones selected, still changeable), idea, name, optional links, and "Create project". The remembered choice is written after a project is created. The first-run path is unchanged.
- **Draft recovery** uses `sessionStorage` and is unchanged on the first-run path. A restored draft shows a Callout with "Start over" and "Dismiss".
- **Links step.** Hackatime is wired through `HackatimeProjects.tsx`, which draws nothing while its project list is empty. Hackatime is not connected on this base: the coding-hours row shows a neutral waiting line while Hackatime is off or not configured and nothing is stored (see [projects.md](projects.md)).
- **States.** Idle, pending ("Creating"), field error (at the field; the first one takes focus), server error (a Callout above the action), blocked storage, restored draft.
- **Review step.** The project card (cover, name, track badge, description), with Back and Create project. Back and the step bar are the way to change an answer.
- **Spacing.** The space above the step bar and between the bar and the question is small on every step (page top padding `clamp(8px, 3vh, 28px)`, body top padding `clamp(4px, 1.5vh, 16px)`).
- **Responsive.** 320 to 1440 with no sideways scroll; targets 44px; the action bar stacks on phones.

**Not in the code, not carried as current:** the 18 Nov kind-tile lock-in effect (a hatched sweep, registration marks and a track rise), the Phantom-style hover lift, and the sparks list and preview card. They were tried in the minimal pass and are gone from the wizard.

## Ship

The Ship tab on the project page is an entry: a stage strip, one status sentence, the count of checks left, and one primary link. The primary link is "Review and submit", or "View ship status" when nothing can be submitted. "View in Review Queue" shows while submitted. Hardware keeps its Lapse and funding sections ([projects.md](projects.md)).

The focus page `projects/[id]/ship`:

- A back control to the project's Ship tab. The heading is "Submit <project>".
- Step 1, "Check": the checklist, the change note when one is required, a confirmation checkbox, and one primary "Review submission".
- **Checklist rows.** A row shows its state in words: "Done" when it passes, "Blocked" when it fails, "Waiting" otherwise. The state word is plain text, not an outlined pill; Done uses the success ink, Blocked the warning ink with a heavier weight, and Waiting is muted with a dashed underline. The tick and the empty square carry the same meaning. No red cross is used for an unmet check: the reason is in muted text.
- **Hard blockers** keep the primary button disabled, with the first blocker as its description.
- **Missing note or confirmation** shows an inline field error and takes focus.
- **The requirements heading** carries "N ship checks left." from the same function as the Ship tab. It is absent when none are left.
- **AI use choices** sit in two columns from 560px, and one column below. Each row keeps its 44px target and has no margin under it.
- **Submitted, in review, approved, banned** states keep their content: the stamp for submitted, "Take it back", "Request an update", the reviewer note, and the changes-requested block.
- **Changes requested.** The Ship panel leads with "Changes requested", then the reviewer's reason and note exactly as saved (a missing note says the reviewer left none), then three plain steps: read the note, update the project and journal, ship again with a change note. The submit button keeps its label. The "View in Review Queue" link keeps its own logic.

## Journal writer

Two focus pages: a new entry and an edit. Both use a 760px column with a back control to the project.

- One flat form with hairline dividers and no cards inside cards. The toolbar keeps Bold, Italic, Heading, Link, List, Photo and Preview. Preview hides the ruled box.
- The writing box is ruled: faint lines in the grid-line token at the text's line height. The rules scroll with the text (`background-attachment: local`), sit under the text and never across it. They are off under strong contrast, system contrast and forced colours.
- The Ore estimate ("About N Ore once approved.") starts with the Ore gem. The gem is decorative (`alt=""`), and the sentence still says "Ore".
- Save state is inline text: "Not saved yet", "Saving", "Saved", or "Not saved. Check the marked fields.". Errors sit at the field through `InlineError`. One primary Save button.
- Unsent text stays in the browser if the page reloads (restored draft Callout).
- The 8-hour journal rule and its messages are unchanged by these passes. The Lapse recording rule is in [projects.md](projects.md).
- Locked, hours error, new and edit states keep their content.

## Sign-in

`/dashboard/sign-in` is a focus page built from `SignInFrame.tsx`. The column is one paper sheet: the helmet mark and the LOADOUT wordmark, the title, one lead line, then one action. It keeps 16px page margins on phones.

The page shows one state at a time:

1. **Password gate.** When the platform password gate is locked, the page shows an "Access password" field and a Continue button. The field is checked by `app/api/auth/platform-gate/route.ts`. A wrong password is announced next to the field. Any other error sits above the sign-in action in a live Callout.
2. **Ready.** When the gate is open and Hack Club Auth and the database are both configured, the page shows one primary link to `/api/auth/hackclub/start`. The endpoint redirects to the provider. The link is a plain anchor because it leaves the site.
3. **Not configured.** When the required HCA values or `DATABASE_URL` are missing or invalid, the page shows a `ConnectionPlaceholder` with the status "Not configured", a short explanation, and a disabled sign-in button. No provider request is started.
4. **Callback error.** `/api/auth/hackclub/callback` returns a fixed error code. The page maps known codes to a plain Callout. Unknown values render no message. Provider descriptions, authorisation codes, tokens, secrets and raw exception messages are never shown or logged. Without a safe configured origin in production, the callback returns a generic 503 rather than trusting the request host.
5. **Success.** The callback creates the session and redirects to `/dashboard`.

Rules that bind the sign-in work:

- The sign-in asks only for the scopes it needs: `openid profile slack_id verification_status` (`HCA_SCOPES` in `lib/platform/hca.ts`). It does not request or read a birthday.
- Eligibility depends only on `verification_status` (`lib/platform/eligibility.ts`). The age range of 13 to 18 is an owner decision recorded in the README index; it is enforced through that verified state, not through a birthday field.
- The callback uses the exact callback URI set statically in configuration. Request parameters cannot change it.
- A refresh restarts from the sign-in entry. OAuth state lives only in short-lived HttpOnly cookies. The page adds no `localStorage` or `sessionStorage` state.
- No return URL, enrolment path, eligibility statement or age-policy copy is added here.

## Admission (pilot gate)

`LOADOUT_ADMISSION_REQUIRED=true` turns the gate on (`lib/platform/eligibility.ts`). The states are `ok`, `unverified` and `not_admitted`.

- Gate off: the current eligibility status and action behaviour stay.
- Gate on, verified and in any configured cohort: the eligible state, and participant writes are allowed.
- Gate on, not verified or not in the cohort: the Eligibility row on Settings says **"Not admitted yet. Participant changes are unavailable until your account is verified and any configured pilot cohort allows access."** Participant write actions return the same state.
- Account reads and sign-out stay available in every state.
- The state is text, never colour alone. There is no banner, badge, icon or appeal process in the copy.

## Responsive and accessibility

- 320, 390 and 1440 wide, light and dark: no sideways scroll. Targets are 44px. The focus ring is the global 2px outline.
- Errors sit at their field, the first one takes focus, and a summary links to them where there is more than one.
- Live messages: sign-in errors are a live Callout; save state in the journal is status text; the pending button exposes its busy state and cannot submit twice.
- The checklist state words are read by screen readers through the label text, and the decorative tick and square are `aria-hidden`.
- Motion: none is added on focus pages. Reduced motion and the Reduce motion setting turn off the existing transitions.
- Forced colours: the ruled box and decorative marks fall back to system colours.

## Owner questions

1. Whether the wizard should keep its first-run and repeat-run split, or always show the six steps. **[owner: confirm]**
2. Whether the focus gate's "Sign in to continue" should name the platform or stay as it is. **[owner: confirm]**
