# Workbench flows: the focus tasks (P1c, P1d)

Status: implemented on branch `wb/flows`. Owner decisions D1 (the locked design system may change, with the doc updated in the same change) and the Workbench plan sections 6.3, 7, P1c and P1d. Skills loaded for this stage: frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations. svg-design and the pixel-art skills were not used (no new icons or sprites; the two kind icons and the arrow already exist).

Design read: a commitment task is one thing at a time. The page has a way back, one primary action and errors next to the field they belong to. Nothing decorates.

## Scope

1. New project wizard (`/dashboard/projects/new`).
2. Ship submission as a focus page (`/dashboard/projects/[id]/ship`), with the project page's Ship tab reduced to an entry that links to it.
3. Journal writer (`journal/new`, `journal/[entryId]/edit`) as a focus page.
4. Sign-in (`/dashboard/sign-in`), restyled only.
5. Bare mode: `lib/platform/nav.ts` `isBarePath` lists the focus addresses; the `(focus)` route group holds the pages.

Not touched: submission rules, eligibility, the 8-hour journal rule and its messages, media upload behaviour, Hack Club Auth, the admin gate, the other project tabs and the Projects list (another stage). Order checkout and account linking are not pages in this repo (an order is a form on the item page; there is no linking page), so nothing moves for them.

## Wizard

- First run (nothing remembered): the six explanatory steps in the same order (kind, track, idea, name, links, review), the 880px bare column, the Close control. The lock-in sweep (hatching, registration marks, press and rise animations) and the hover lift are gone. A chosen tile is shown by its border, a filled marker and the radio itself. The one confirmation is the review step ("Ready to start?") and the welcome line on the new project's page.
- Repeat run (a kind and track are remembered): one compact page, same order top to bottom: kind and track (remembered ones selected, still changeable), idea, name, optional links, Create project. No sparks list, no preview card, no step strip. Errors sit at the field and the first one takes focus. The remembered choice is written after a project is created and read with `localStorage` inside try/catch; with storage blocked the first-run path shows and everything works.
- Draft recovery (sessionStorage) is unchanged for the first-run path.

States: idle, pending ("Creating"), field error, server error (Callout above the action), blocked storage, restored draft (Callout with Start over and Dismiss).
Responsive: 320 to 1440, no sideways scroll, targets 44px, the action bar stacks on phones.

## Ship

- Ship tab: stage strip, one status sentence, the count of checks left, one primary link "Review and submit" (or "View ship status" when nothing can be submitted), "View in Review Queue" while submitted. Hardware keeps its Lapse and funding sections.
- Focus page: back control to the project's Ship tab; h1 "Submit <project>"; step 1 "Check": the checklist, the change note field when one is required, the confirmation checkbox, one primary "Review submission". Hard blockers keep the primary disabled with the first blocker as its description. Missing note or confirmation show inline field errors and take focus. Step 2 "Review": a plain summary (project, track, note, confirmation), primary "Submit for review", secondary "Back". Server errors show at the field or in a Callout.
- The submitted, in-review, banned and approved states, "Take it back", "Request an update", the reviewer note and the changes-requested block are the same content and actions, now on the focus page.

## Journal writer

Focus page, 760px column, back control to the project. Calm editor: one flat form, hairline dividers, no cards in cards, toolbar kept (Bold, Italic, Heading, Link, List, Photo, Preview). Inline save state ("Not saved yet", "Saving", "Saved", "Not saved. Check the marked fields."), errors at the field through InlineError, one primary Save. Unsent text stays in sessionStorage. The 8-hour and hours messaging, the Ore line, photo rules and upload code are unchanged.

## Sign-in

Same frame and content, one primary action per state, restyled on the tokens.

## Acceptance

- `isBarePath` tests updated and passing; every old address still resolves.
- wizard.spec.ts keeps its step, keyboard, axe, 320 and draft coverage; new tests cover the repeat path, remembered choice, blocked storage and no decoration in the DOM.
- ship.spec.ts covers the tab entry, the focus page checks, the review step, inline errors, take back.
- journal-writer.spec.ts keeps its assertions; the writer is reachable as a focus page.
- Keyboard-only completion of New project, Journal entry and Ship is covered.
- design-debt counts do not rise; `wizard.css`, `ship.css`, `journal-writer.css`, `signin.css` hold the feature rules and the wizard, journal and ship hunks are removed from `minimal.css` and `focus.css`.
