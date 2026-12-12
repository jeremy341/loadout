# Create a project: one flow, one track step

**Surface:** New project, `apps/landing`, signed-in participant platform (`/dashboard/projects/new`).
**Status:** implementation brief, 9 December 2026. Built from the owner-reviewed flow spec (owner reply "seems great" approves its four decisions). Draft copy is used where the spec marks it draft. Policy values are provisional. The visual direction is the room (mockup direction D), laid out in the Room layout section below, on the existing Field Zine tokens and `components/ui`. Flow, validation, copy and saving are unchanged by the room.

## Design read

A requisition sheet. The builder chooses the part they will keep building, then fills a short bill of materials: idea, name, optional links, and a plain tick list of what the review will look at. Flat, quiet, square, one filled button per screen. No XP bars, badges, confetti or new motion. The screen is used every day, so the bet is speed and clarity: a builder who has made one project makes the next without re-reading anything.

Direction: industrial utilitarian, which is the locked Field Zine theme (`docs/design/system/ui-theme.md`). Counterfactual test: the track step is four cut-out drawings with the requisition levels printed once under them, which no generic wizard has. No new palette, type or radius. Colours and type come from tokens only.

## Skills

Loaded for this change (room layout pass): frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations, svg-design, pixel-art-sprites, pixel-art-animator, accessibility. Specialist outcome: no new SVG or sprite is drawn (the existing `check.png` tick and the four track sprites are reused through `TrackIcon`), and the only motion is the progress fill (see Motion), so the SVG and sprite skills produced no asset.

## Changes in scope (the four approved decisions)

1. **One track step.** Tools, Systems, Compute and Hardware sit on one sheet. Kind is still derived from the track (`kindOfTrack`). Both software and hardware have five steps: Track, Idea, Name, Links (Build for hardware), Check.
2. **One flow for every builder.** `NewProjectCompact` and its branch are removed. A returning builder gets the same steps with the last track already chosen and labelled "Your last track". Nothing is chosen silently: with no memory, or invalid memory, nothing is chosen.
3. **Hardware step 4 is a build-file checklist.** No Lapse button, link or sentence on the creation screen. Creation never requires build files. Unmet items say "Not yet" in words, no cross. Met items use the existing tick sprite and say "Done". The ship gate is not changed.
4. **Coding hours is a neutral waiting row.** Never blocks, never shows a number, never invents a project. A failed lookup shows the same row with a "Try again" text link.

## Flow and states

| Step | Heading | Needs | Notes |
|---|---|---|---|
| 1 Track | Which track is it? | one of four tracks | error "Pick a track to continue." (one string, also from the server) |
| 2 Idea | What's your idea? | 10 to 500 characters (provisional) | ship hint under 40 characters |
| 3 Name | What's it called? | 1 to 80 characters (provisional) | none: no public notice (owner, 11 Dec 2026) |
| 4 Links / Build | Link it up / Build files | nothing | Skip while both addresses are empty |
| 5 Check | Ready to start? | nothing | the card and the two addresses, centred; Create project |

States: empty, partial, field error, server error on step 5, request failed (new), saving, saved, restored draft, rate limited, not eligible. Details follow the flow spec, sections 3 and 4.

- **Remembered track.** Applied once after mount, only when there is no restored draft. It is not a draft: it does not make Close ask, and it is not written to the session draft. It is replaced the moment the builder picks. A label line is reserved in every part so applying it moves nothing.
- **Request failed.** The action catches a thrown request and returns a "Could not create the project" message, shown as an alert callout. The draft stays.
- **Saving.** The button reads "Creating project" and is busy. A polite status line announces it.
- **Coding hours row.** Not connected (or not configured) and no stored link: the waiting row. Ready to connect or linked: the existing Hackatime panel, unchanged, so consent, mapping, refresh and unlink keep working. A stored link while the feature is off keeps the removal control. Linked with a failed last check: no hours or project names are shown; the failed line and "Try again" show, and the refresh, change-account and unlink controls stay.

## Room layout (direction D)

Design read: one clean sheet of paper handed over at a quiet desk. The question is the only large thing, the answer sits right under it, one yellow button is the obvious next move. Counterfactual: the four cut-out drawings stay, and the progress is a row of labelled paper blocks, not a bar with a percentage.

**Frame.** The flow is a full-screen room: the focus card (`.pf-focus-card` holding `[data-focus-width="creation"]`) takes the whole viewport (`100dvh`, no gutter, no max width) and the platform's Display row is hidden for this route, so nothing from the shell shows behind it. The impersonation bar, when present, stays above the room as the one thing the room never covers (staff safety). The room is a column: top, scrolling body, pinned footer (`.pf-wiz-footer`). The page shade is the token gradient (`--pf-page-top`, `-mid`, `-end`).

**Top.** One row in a 760px column: Close (a plain X) on the left and the step rail beside it; there is no Display button in the room. The rail is described in Mine rail below. A "Step n of 5: name" line is kept for screen readers only. The step names stay buttons: a finished step can be reopened, a later step is disabled until the earlier ones are valid.

**Body.** There is no sheet around the content. The question is an `h1` in the pixel face at 38 to 64px, centred, a short centred lede in the body size, then the answer, in one 640px column on the page ground. Every step is centred on the room's middle line (owner: left-aligned content "feels weird"): the heading, the lede, the hints and errors under an answer, the name field's text, the spark rows and the project card. Fields and paper boxes keep their own left-aligned text. Short steps are centred vertically and long ones scroll inside the room. Boxes that group an answer (track cards, the coding-hours panel, the build checks, the project card) are the system's wavy-edged paper boxes. This follows the layout of Phantom's new-project dialog (described only; nothing copied), in LOADOUT's own type, colours and boxes.

**Steps.**
1. Track: four paper cards in a 2 by 2 grid (one column under 700px), each with the `TrackIcon` drawing, the track name in the track ink, one line of the existing build text, and "Selected" or "Not selected" in words. Selected is a rust edge, a panel tint and the word; the yellow plate is never used on a card. The requisition line and the pick hint sit under the grid. At 1280 by 800 the step fits without scrolling.
2. Idea: one textarea, the "n / 500" counter in the figure face, "Need a spark?" with three suggestions as plain rows and "More ideas" as a text link, Undo as before.
3. Name: one large underlined field in the pixel face and the live project card (`ProjectPreviewCard`) under it, tipped about 1.2 degrees, 340px wide.
4. Links or Build files: two address fields side by side (one column on phones), then the coding-hours row or the Hackatime list, and for Hardware the build-file checklist.
5. Check: everything centred: the headline, the card, and the two addresses under it. No lede line, no public notice, no build check on this step (the build check runs at ship). Its scroller keeps a tab stop in case a small screen scrolls.

**Footer.** Back (ghost, left, absent on step 1) and Next (the one yellow primary, right). On the last step the primary reads "Create project". Skip still replaces Next on the links step while both addresses are empty.

**Contrast and forced colours.** All colours are tokens. The step number sits on the page, so it uses `--pf-paper-title`, never `--pf-figure`. Forced colours and strong contrast fall back to borders through the existing paper rules.

## Polish pass (10 December 2026)

Status: repairs only; the centred layout, the five steps, validation and saving are unchanged. Screenshots of every step at 1440, 390 and 320 in both themes showed these faults, and each is fixed:

- Only the chosen part carries a state word ("Selected", as the design system says). "Not selected" three or four times said nothing the radios do not. This replaces "Selected or Not selected" above.
- The first lede names the track once. The idea lede drops its middle sentence. Short centred lines are balanced, so no single word is left on a line.
- One length rule at a time on the idea step: the help line steps aside while the error shows. Suggestions start with a capital.
- Name step: the visible "Up to 80 characters." repeated the counter, so it is for screen readers only; the counter and error sit centred. There is no public-project notice (owner, 11 Dec 2026). The card's cover is 16 by 6, as on the Projects grid, and the step uses a tighter gap, so the whole card fits at 1440 by 900.
- Check step: both addresses stack label over value.
- The restored-draft notice is centred: its two words and its two actions.
- Links: the two address fields stay level when one shows an error. Build: no empty tick column while nothing is met, and no second "optional" paragraph.
- Screens up to 700px tall use less air around the rail, the body and the footer; up to 360px wide the question is 32px (40px with large reading text).

Skills loaded for this pass: frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations, svg-design, pixel-art-sprites, pixel-art-animator. No new colour, type, sprite, SVG or motion.

## Components and tokens

Reuse `Button`, `Callout`, `Input`, `Textarea`, `InlineError`, `PfModal`, `ProjectPreviewCard`, `TrackIcon`, `.pf-wiz-*` classes, `ul.pf-z-checks`. New: a build checklist component and a coding-hours row component, both on existing tokens. Parts are labelled by their track name and described by their build line, so a radio's accessible name is the track name alone.

## Responsive and accessibility

- The room is full width at every size. From 700px the track cards form a 2 by 2 grid and the name step puts the project card beside the field. Under 700px everything is one column and the project card sits below the name field. No horizontal scroll at 320, 375, 390px; 16px gutter.
- Keyboard: arrow keys move between parts, Space selects, Enter advances and never submits (Enter in the idea box is a new line), Escape closes the leave sheet, focus moves to the step heading on step change (not on load or a restored draft), focus moves to the field or first part on error.
- Screen reader: the progress bar is a list named "Steps" with `aria-current="step"`, each segment a button named "Track, current step" and so on; parts are a radio group named "Track"; checklist states are words ("Done", "Not yet", "Waiting", "Optional"), never a tick alone; the preview card is an `aside` and not a live region; saving and failed-request messages are announced.
- WCAG 2.2 AA: 1.4.1 (words carry the state), 2.4.7 and 2.4.11 (focus visible, not obscured; the bar is not sticky), 2.5.8 (44px targets), 3.3.1 to 3.3.3 (errors beside fields), 3.3.7 (draft and remembered track), 4.1.3 (status messages).
- Leave sheet: Stay is the filled button, Leave is a text button.

## Motion

None. The cart stands still on each step and the rail is redrawn when the step changes; the old progress fill transition went with the five lines. Inherited button press and the focus ring are unchanged, and the theme's hover boil stays off on the question sheet.

## Mine rail (10 December 2026)

Status: built after three live variants (screenshots and critique in `internal/reports/mine-theme-2026-12-09/build/create-room/`). Not reviewed by the owner yet.

**Why.** The room was clean but generic: five thin rust lines labelled "01 Track" is the stepper every product has, and nothing on screen but the card's "0 M" said mine. The owner liked the order rail with the pixel ore cart, so the progress, the one element that carries meaning on every step, is that rail. Restraint: nothing else is added.

**Variants.** A (chosen): one continuous rail over the five step names, the cart standing over the current step. B: the rail as the room's floor above Back and Next, the names alone at the top; it split one meaning across the top and bottom of the screen and read as a footer rule. C: the cart riding on the old thin lines; the cart stood on something that is not a track, and numbers, underlines and the cart all said the same thing.

**Anatomy.** `WizardRail.tsx` and `wizard-rail.css`. A picture row (`aria-hidden`): the order rail's sprites, one rail all the way from the left edge to the buffer (`rail-end`), gold (`rail-laid`) as far as the builder has come, reaching under both wheels of the cart, steel (`rail-ahead`) beyond it, and the empty `ore-cart` standing over the middle of the current step. A text row: the ordered list "Steps" of five buttons, no numbers. Done: the order rail's 12-unit pixel tick and the name in ink. Current: bold rust (dark: peach), `aria-current="step"`. Later: muted. Each button's name is "Track, done", "Idea, current step" or "Name, not started".

**Pixels.** One art pixel is 2px under 700px (a 32px cart, 10px track) and 3px from 700px (48px, 15px), at every reading size; only the words scale. On the dark page ground the steel piece has no contrast and the track ahead read as bare sleepers, so in the dark theme the track ahead is `rail-ahead-dim`, a new piece in the same builder (rail in the darker yellow, plate sleepers). Laid and ahead differ in lightness in both themes, so they hold in greyscale.

**Responsive and reading size.** Container queries in em on the step names: under 26em the tick sits over its word; under 17em (large text on a phone) the names wrap as whole words and the cart keeps its share of the line. No sideways scroll at 320 and 375, or at 200%.

**Skills.** Loaded for this pass: frontend-design-ui-ux, frontend-design, design-taste-frontend, emilkowal-animations, svg-design, pixel-art-sprites, pixel-art-animator. Specialist outcome: one new track piece drawn in the existing Python builder; no new SVG (the tick is reused); no motion (the animation skills' advice for a daily tool was to leave it still).

## Acceptance

See flow spec section 7, items 1 to 32. The browser checks run in `e2e/wizard.spec.ts` and `e2e/phase1-decisions.spec.ts`, plus axe on every step, light and dark, at 390 and 1440px. Design debt (`bun run design-debt`) must not rise.

## Open items carried from the spec (not decided here)

Ladder in the requisition line (spec question 1); hardware build rules and whether the ship gate follows (question 2); the coding-hours name and what a tick means once connected (questions 3 and 4); shared link messages (question 7); default project status (question 11); body size 15 or 16px (question 14); the term "approved hours" (question 15).

## Build handoff

Implement exactly this. Do not redesign, add motion beyond the progress fill, or change the ship gate.
