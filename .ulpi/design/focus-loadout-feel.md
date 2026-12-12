# Focus screens: LOADOUT feel and reading

**Status:** 12 Dec 2026, working brief for one pass. Not reviewed by the owner. A record once built; the design system and [Field Zine](../../docs/design/system/ui-theme.md) stay the authority.

**Surface:** the focus tasks under `app/(platform)/dashboard/(focus)` (Ship with its check, review and status steps; the journal writer, new and edit; the signed-out gate of the focus frame) and the sign-in page. Not the new-project room and not the project page.

**Design read:** a field notebook and a gate pass in the same mine. The focus pages are already Field Zine (paper sheets, pixel titles, tick sprites, submission stamp); what is left reads as a plain web form in places. The pass keeps every layout, step and word of policy, and fixes the parts that look generic or read badly.

## What looked off (BEFORE, 1440, 390 and 320, light and dark)

1. **Signed-out gate of the focus frame.** The h1 falls back to a small unstyled heading, and "Go to sign-in" is a full-width plate with an underline: no page title treatment, not the shared Button.
2. **Sign-in.** The wordmark floats on the page grid at 31px with no helmet mark, the title is a second loose line, and nothing holds the form together. It reads as a blank holding page, not the gate to LOADOUT.
3. **Ship checklist.** Every row ends in a small outlined pill (Done, Blocked, Waiting): eleven boxes inside a sheet, the "fewer boxes" problem in miniature, and the pills compete with the tick sprites. The sheet heading gives no sense of how much is left; the project page's Ship tab already says "N ship checks left" and the ship page does not.
4. **AI use choices.** Seven checkboxes stacked with a 16px margin under each 44px row make the Submit sheet the longest thing on the screen (about 450px for seven one-word choices).
5. **Journal writer.** The writing box is a blank field. The design system calls the writer "one flat form on a ruled column", but nothing is ruled. The Ore estimate ("About 35 Ore once approved.") is plain text, while everywhere else an Ore amount carries the gem.

Full-page captures show the fixed page layer (shade, glow, grid) only in the first viewport; that is how a fixed layer captures, not a page fault.

## Changes

| Part | Change | Reused |
| --- | --- | --- |
| Focus gate (`(focus)/layout.tsx`) | `PageHeader` title and lead, the shared primary `Button` link. Same words. | `PageHeader`, `Button` |
| Sign-in (`SignInFrame`, `sign-in/page.tsx`, `signin.css`) | The column becomes one paper sheet: the helmet mark and wordmark, the title in the zine title face, one lead line (the existing sentence "The participant platform uses your Hack Club account." from the focus gate), then the one action. Left-aligned inside the sheet. | `Logo`, `pf-paper`, `pf-z-title` |
| Ship checklist (`ShipPanel`, `ship.css`) | The state word stays, without its outline: Done in the success ink, Blocked in the warning ink and weight 600, Waiting muted with a dashed underline. The Requirements sheet heading carries the same "N ship checks left." line as the Ship tab, from the same functions; nothing when none are left. | `shipChecksLeft`, `shipChecksLine`, Panel `action` |
| AI use choices | Two columns from 560px, one below; no margin under each row, so the rows keep their 44px targets and the list halves. | `Checkbox` |
| Journal writer (`journal-writer.css`, `JournalWriter`) | The writing box is ruled: faint lines in the grid-line token at the text's line height, scrolling with the text. Off in strong contrast and forced colours. The Ore estimate line starts with the Ore gem. | `--pf-ln`, `ore.png`, `pf-ore-icon` |

No new sprite, no new colour, no new dependency, no schema change. No copy is invented: the only new visible text is the existing "ship checks left" line and the existing gate lead.

## States

- Ship: draft, logging with blockers, changes requested, submitted (stamp), in review, approved, banned keep their content; only the checklist and the AI choice layout change. The review step is unchanged.
- Journal writer: new, edit, locked, hours error and restored draft keep their content; preview hides the ruled box as before.
- Sign-in: not configured (placeholder block), configured (one link), password gate (field and Continue), error callout. Each stays one primary action.

## Responsive and accessibility

- 320, 390 and 1440, light and dark: no sideways scroll; the sign-in sheet keeps 16px page margins on phones.
- The checklist state words remain `aria-hidden` (the screen-reader text in the label already says done, blocked or waiting); colour is never the only signal.
- Rules in the writing box use the grid-line token (6% to 8% ink), under the text, never across it; off with `data-strong-contrast`, `data-system-contrast` and forced colours. The ruled background scrolls with the text (`background-attachment: local`).
- The Ore gem is decorative (`alt=""`); the sentence still says "Ore".
- 44px targets kept everywhere. No motion added.

## Acceptance

- AFTER screenshots for every BEFORE state at the same sizes; typecheck, ESLint on changed files, design-debt not higher, the ship, journal-writer and sign-in browser specs and their axe checks pass.
