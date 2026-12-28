# Focus tasks and sign-in

**Status:** record of the focus pages and the sign-in gate as they are built on this base, written from the code on 15 Dec 2026. It replaces the focus, wizard, ship, journal and sign-in briefs of Nov and Dec 2026 (removed; see git history). Where a dated brief and the code disagree, the code wins. Items the owner has not settled are marked **[owner: confirm]**. The tokens and the rules for the platform stay with [platform-shell.md](platform-shell.md), [DESIGN.md](DESIGN.md) and `docs/design/system/ui-theme.md`.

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

One flow for every builder. The wizard has five steps: Track, Idea, Name, Links (Build for Hardware) and Check (`lib/platform/wizard.ts`). Kind is not a step; it follows from the track picked on the first one. The compact first-run and repeat-run paths of the autumn briefs are gone (`NewProjectCompact` is not in the code).

- **Room layout.** Redrawn 28 Dec 2026 after the New project flow of Phantom, another Hack Club YSWS (layout and box treatment only; LOADOUT keeps its colours, faces, sprites, grid and grain). The wizard is a full-screen room. The focus card takes the viewport and the Display row is hidden for this route. The top row, in a 760px column, has a Close control and the progress: one short line per step with its number and name under it, filled as far as the builder has come. Each step's question is the page's `h1`, centred in the pixel face, then a lede and the answer in one centred 640px column that sits in the middle of the room. The footer has Back (ghost; absent on step 1) and Next (the one yellow primary). On the last step Next reads "Create project".
- **Boxes.** LOADOUT's own, as the homepage uses them. What you read sits on a torn sheet (the track cards, the coding-hours and build-file boxes, the addresses, the notices). What you type in or press is square ink with a hard offset shadow. What is still empty is a dashed slot (the sparks, a Hackatime project not yet picked). No rounded corners and no woven fill.
- **Track.** The homepage's four track sheets, four in a row from 1100px and 2 by 2 below: a little tilted, each with its numbered ink tab and its drawing breaking the top edge, the track name, a line on what the work is and the kinds of thing it takes as tags. A line under the grid says apps, games and websites count too. A sheet straightens and lifts when pointed at, the drawing hops and the name is underlined in the track colour. The chosen sheet lies straight on lighter paper with an accent tab and the word "Selected", and the other drawings step back. A pointer click on a sheet moves on to the idea after a 380ms beat.
- **Idea.** One textarea of 10 to 500 characters (provisional). "Need a spark?" offers three suggestions as dashed rows that fill when pointed at, and "More ideas" is a text link. Undo is available.
- **Name.** One large underlined field, 1 to 80 characters (provisional), and the live project card (`ProjectPreviewCard`) under it. There is no public-project notice.
- **Links.** Two address fields side by side (one column on phones), then the coding-hours box, or the Hackatime projects as tiles when it is connected (see [projects.md](projects.md)). For Hardware this step is Build: a build-file checklist.
- **Check.** The question, the project card, and the two addresses side by side on one sheet as wide as the card. No build check here; the build check runs at ship.
- **Remembered track.** A returning builder's last track is applied once after mount, labelled "Your last track", only when no draft is being restored. It is not a draft: it does not make Close ask, and it is replaced the moment the builder picks.
- **Keyboard and screen readers.** Arrow keys move between the parts of a choice, Space selects without leaving the step, and Enter advances without submitting (Enter in the idea box is a new line). Focus moves to the step heading on each change, and to the first field or part on error. Escape on a changed form opens the leave sheet, where Stay is the filled button and Leave is text.
- **States.** Empty, partial, field error, server error on Check (a Callout above the action), request failed ("Could not create the project", an alert Callout; the draft stays), saving ("Creating project", busy, with a polite status line), restored draft (a notice above the column with its two actions), rate limited, not eligible.
- **Motion.** A new step comes in from the side the builder moved towards, each part a beat after the one above it, and the progress line fills. Track sheets that are not picked lift in steps on hover, and their drawing hops. Nothing moves on load, and nothing moves with reduced motion or motion paused.
- **Responsive.** 320 to 1440 with no sideways scroll. The question is 32px at 360px wide and below (40px with large reading text). Targets are 44px.

### Keyboard and focus (wizard)

- Enter in a one-line field or on a radio moves to the next step when the step is valid. When it is not valid, Enter shows what is wrong and stays. Enter never submits the form.
- Enter in the idea box is a new line. The builder moves on with Next.
- Focus moves to the step heading (`tabindex="-1"`) on each step change, and not on first load. Errors are announced in place.
- A keyboard alone can finish all five steps. Targets are 44px or more, and the focus ring is the global one.

## Ship

The Ship tab on the project page is an entry: a stage strip, one status sentence, the count of checks left, and one primary link. The primary link is "Review and submit", or "View ship status" when nothing can be submitted. "View in Review Queue" shows while submitted. Hardware keeps its Lapse and funding sections ([projects.md](projects.md)).

The focus page `projects/[id]/ship` (`ShipView.tsx` draws it, `ShipPanel.tsx` holds the flow, `lib/platform/ship-summary.ts` the hours, the Ore and the fix links). Redrawn 28 Dec 2026. The column is 1040px; boxes are plates ([platform-plates.md](platform-plates.md)).

- **Top.** A back control to the project's Ship tab, then the cover, the heading "Submit for review" (or "Ship status"), the project name, its track and the new hours.
- **Steps.** Check, Describe, Confirm. The current one is the first that is not finished; the review step is Confirm. In the check step each links to its plate.
- **Two columns from 1024px.** Left: what is missing, then the fields. Right, held in view: the hours, the Ore if every hour is approved, what happens after the button, the confirmation and the one filled button. One column below that, in the same order. Large reading sizes do not hold the right column.
- **Checks.** Only failing checks stand open, each with its reason and a link to where it is fixed. Passed checks, and those that wait and never block, fold into one line ("15 checks passed"). The confirmation and the change note are fields on this page, so they are not rows in the list. The new-hours check carries a bar.
- **Hard blockers** keep "Review submission" disabled. It says how many checks are left, and its description names the first blocker.
- **Fields.** The change note first when one is required, then the Capability Statement and AI use. The estimated percentage and the description of generated work show once a category other than "No AI" is ticked, or when either has an answer.
- **Missing note or confirmation** shows an inline field error and takes focus.
- **Review.** "Review before you submit" is the one torn sheet: what will be sent. "Submit for review" and Back sit in the plate beside it.
- **Submitted, in review, approved, banned** keep their content: the stamp for submitted, "Take it back" (outlined), "Request an update", the reviewer note.
- **Changes requested** leads the left column: the reviewer's reason and note exactly as saved (a missing note says the reviewer left none), then one line on what to fix.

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

`/dashboard/sign-in` is a focus page built from `SignInFrame.tsx`. The column is one paper sheet: the L mark and the LOADOUT wordmark, the title, one lead line, then one action. It keeps 16px page margins on phones.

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

1. Whether the focus gate's "Sign in to continue" should name the platform or stay as it is. **[owner: confirm]**
2. Whether the Links step should show the Hackatime list before the Hackatime link is switched on. **[owner: confirm]**
