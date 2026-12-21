# Homepage (`/`)

**Status:** superseded on 19 Dec 2026 by [homepage-redesign.md](homepage-redesign.md), the shorter zine-look homepage the owner chose. That brief owns the page order, the effects (removed from `/`) and the copy; the fixed copy rules below still hold wherever that copy now lives. This file is rewritten from the new code once the redesign merges. Original status: record of the public homepage as it is built on this base, written from the code on 15 Dec 2026. It replaces the homepage briefs of Oct to Dec 2026 (removed; see git history). Items the owner has not settled are marked **[owner: confirm]**. The tokens and the public-surface rules stay with [DESIGN.md](DESIGN.md) and the design system.

**Surface:** `apps/landing/app/page.tsx`, `apps/landing/app/_components/home/`, `apps/landing/app/home.css`, `apps/landing/app/motion.css`, `apps/landing/app/depth-dark.css`, and the one inline script in `apps/landing/app/layout.tsx`. Not the platform, not the Docs, and not the 404 or cave-in pages (they keep their own darkness, see [site-navigation-record.md](site-navigation-record.md)).

**Binds to:** [DESIGN.md](DESIGN.md), [brand-and-type-record.md](brand-and-type-record.md) (faces, logo, ligatures), [accessibility-record.md](accessibility-record.md) (WCAG and the display switches), [mole-record.md](mole-record.md) (Orry on the page), [prize-record.md](prize-record.md) (planned prizes).

**Guards:** `apps/landing/e2e/homepage.spec.ts`, `e2e/depth-darkness.spec.ts`, `e2e/accessibility.spec.ts` (axe), `e2e/ore-currency.spec.ts`, `e2e/prize-belt.spec.ts`, `e2e/display-preferences.spec.ts`, the unit test `app/_components/home/copy-truth.test.ts`, and `bun run design-debt` (`scripts/design-debt.mjs`).

## Page order

From `app/page.tsx`:

| # | Anchor | Component | What it is |
| --- | --- | --- | --- |
| 1 | `#top` | `Hero.tsx` | Title scrambles once on load. Primary button: "RSVP NOW →" when the join link is set (`rsvp-url.ts`), otherwise "EXPLORE TRACKS →". Three facts. Scroll cue "Begin the descent". Support line from `site-content.ts`. |
| 2 | `#tracks` | `Tracks.tsx` | The four tracks: Tools, Systems, Compute, Hardware. Research Mode at `#research`, marked "coming", with no bonus Track XP. |
| 3 | `#process` | `HowItWorks.tsx` | How it works. |
| 4 | `#toolbelt` | `Toolbelt.tsx` | Equip a tool. Four steps; rewards are planned. |
| 5 | `#shop` | `PlannedPrizes.tsx` | The planned prize belt. |
| 6 | `#progression` | `LevelsAndRewards.tsx` | Level rail and savings rules. Field Requisition at `#requisitions`. |
| 7 | `#eras` | `Eras.tsx` | Community Eras. |
| 8 | `#faq` | `Faq.tsx`, `FaqAccordion.tsx`, `faq-items.ts` | FAQ. |
| 9 | `#hack-club` | `HackClub.tsx` | "Where LOADOUT comes from": Hack Club facts, LOADOUT's status, Jerry's note. Links to `/docs/team`. |
| - | footer | `SiteFooter.tsx` | Wordmark (`FooterWordmark.tsx`) and "Who's behind LOADOUT?" to `/docs/team`. |

On every load, outside the sections: `SiteNav.tsx` (`#mobile-navigation`), `DocsTab.tsx` ("LOADOUT DOCS", to `/docs/start`), `Mole` (Orry), `AccessibilityTab` (display switches), `ShiftStamp`, `MineEntrance`, `ConsoleGreeting`, `DepthGlow`, `NoiseGrain` and `ViewportAnimations`.

The organiser roster is not on the homepage. It lives on `/docs/team`. The homepage section names Jerry as lead organiser and points there; this brief does not repeat the roster.

## Copy that is fixed

These are owner decisions. `copy-truth.test.ts` fails the build if the homepage drifts from them.

- Research Mode promises no bonus Track XP and is marked coming.
- A ban freezes Ore. Nothing is taken back.
- Savings: up to 30% off with a Field Requisition. 40% needs a General Requisition, and none are issued yet.
- No start date has been confirmed. Do not write "there's no start date".
- Time tracking copy names Lapse for Hardware projects, and does not say "other non-code work".
- LOADOUT is in development. It is a proposal, and Hack Club has not accepted it yet. Do not write "backed by" or "official".
- Hero support line: "Build tools, servers, GPU projects or hardware. Earn Ore for approved work and spend it on your next build."
- Levels: LV.20 takes about 275 approved hours in one track. Levels never reset. The level discount is up to 20% at LV.20.
- Field Requisition: 10% off one prize that costs 400 Ore or more.
- Eras are a shared technical theme. Era Points are separate from Ore and Track XP. The Ore bonus is planned: qualifying projects may earn it on the approved base award, and the final launch configuration is still being finalised (`Eras.tsx`). No percentage is printed on the homepage. Era changes do not reset lifetime Ore, Track XP or shipped work.
- Toolbelt: "Ore planned, once per tool", "Ore planned for each verified user", "Working numbers. Nothing is paid yet." The step text gives 25 approved hours.
- Show the final price before the order ("You see the final price before you order").
- RSVP is interest, not enrollment. The copy record states this rule; the wording was not found verbatim in the homepage components, so check it when the copy next changes. **[owner: confirm]**

Older copy about an IRL build weekend is not in the code and is not carried here. Its brief was removed in this pass; `git log` has it.

## Identity and palette

The page is industrial, field-manual, pixel signage, ink rules and one accent. It has no gradients, glow, glass or rounded SaaS cards, except the depth shade and the footer wordmark glow described below.

Dark theme (the default; the `#theme` switch is off):

| Token | Value |
| --- | --- |
| Page (`--bg`) | `#222627` |
| Boxes and docs panels (`--pl1`, `--pl2`, `--surface`) | `#2C3132` |
| Text (`--fg`) and muted text (`--mut`) | `#E9EBE7` and `#A7AEAB` |
| Primary accent (`--ac`): buttons, logo, markers, icons | blue `#5E9EF4`, text `#16191A` |
| Secondary accent (`--hl`): links, brackets, active contents item, selection | teal `#6FC2BB` |
| Box outline (`--edge`) | `rgba(233, 235, 231, .22)` |
| Grid line (`--ln`) | `rgba(233, 235, 231, .06)` |

Light theme (`#theme:checked`): paper `#DDD3BF`, ink `#1A1714`, muted `#463F34`, accent rust `#C4491F`, paper stock `#FBF3E4` and `#EEE5D5`. The docs tab is Bolt yellow `#E3C26B` with ink text, and the footer wordmark glows yellow in light mode.

Icons are the first site's pixel sprites (`public/loadout/sprites`), tinted through a filter: as drawn in light mode, and turned from yellow to blue in dark mode. The logo is the hexagon mark with the Jersey 10 name (`Logo.tsx`), in the nav, footer and docs sidebar. Faces and ligatures are in [brand-and-type-record.md](brand-and-type-record.md).

## Depth and the mine

The page is a descent. Depth markers count down the page ("-000 M" to "-900 M"), and the 404 sits at -1404 M in near-black rock.

- **Depth strips** (`.home .pit`): 160px tall, an 88px numeral (44px on phones) and a label in Jersey 10 at `clamp(28px, 3vw, 44px)` (20px on phones). Both sit over the hatching and are clipped to their text, so no plate sits behind the label. The label was enlarged at the owner's request on 17 Oct 2026.
- **Numerals** are faint until a pointer lights them (`DepthGlow.tsx`). A deeper marker lights more strongly. On touch screens, or wherever the lamp never runs (`(hover: none), (pointer: coarse)`), the numeral and label rest at `--mut`, at least 3:1 in both themes.
- **Depth darkness** (`depth-dark.css`): one fixed layer above the page background and grid and below the content (z-index 1; content 2, nav 50, grain 40). Its opacity follows the scroll position through `animation-timeline: scroll(root)`, from 0 at the top to 1 at the footer. There is no scroll listener and no React state. Dark theme: a radial shade `rgba(6, 8, 9, .6)` in the middle to `rgba(0, 0, 0, .86)` at the rim. Light theme: the paper keeps its colour and only the rim deepens (`rgba(26, 23, 20, …)`). A browser without scroll-driven animations shows no layer. The layer is `aria-hidden`, ignores the pointer and holds no text. It stays under reduced motion, because it is a colour tied to the scroll and nothing moves. Hide extra markings removes the depth lighting.
- **Rulers and depth navigation are not built.** The numbered top and left rulers (`SheetRuler`, `ruler.css`), the depth-navigation rail and the "Begin the descent" stops on the rail were drawn in the Oct briefs but are not in the code on this base. The rulers were removed; the design-system doc was corrected to match. The scroll cue stays.

## Motion and effects

The owner's rule (12 Dec 2026): the homepage effects stay. Only their timing, reach and failure cases change. Each effect below is in the code and has a guard or a manual check.

| Effect | Where | Behaviour | Guard |
| --- | --- | --- | --- |
| Film grain | `NoiseGrain.tsx` | Full-screen grey noise, 33% opacity, redrawn every 100ms. Reduced motion gets one still frame. | Hide background grid switch |
| Hero title scramble | `ScrambleHeadings.tsx`, selector `.home .h1` | Runs once on load for 1800ms. It starts when the drop lands, so the headline is never unreadable and moving at once. The name stays in the DOM. | `homepage.spec.ts`: "the hero title scrambles on load, keeps its name, and settles on the real text" |
| Section headings | — | **Not scrambled.** The Oct 11 rule that each `h2` scrambles once is superseded. | `homepage.spec.ts`: "section headings are not scrambled" |
| Hero facts | `HoverScramble.tsx` | Hovering a letter scrambles it and its two neighbours for about 0.2s. A letter cannot restart until it settles. | `homepage.spec.ts`: "hero facts scramble under the pointer and settle back to their text" |
| Magnetic corners | `MagneticCorners.tsx` | Four brackets around each hero button. Active within 40px, released at 48px, leaning at most 4px toward the mouse. Faint when idle. | `homepage.spec.ts`: "the magnetic corners lean at most 4px" |
| Section corners | `home.css` (`.home .sect > .h2`) | Four registration marks, 16 by 2px, in `--fg`, on the section headings. Cards and buttons get none. Static only. | `homepage.spec.ts`: "section headings carry the four corner brackets, and nothing else gets them" |
| Reveals | `Reveal.tsx` | Triggered slide-in per section and per card stagger. Not a scroll-scrubbed fade. A section already in view at hydration stays shown. | `homepage.spec.ts`: "sections reveal with main's triggered slide-in, not a scroll-scrubbed fade" |
| Margin ASCII | `AsciiField.tsx` | Drawings in the margins. Visible from 640px up. Each drifts on `ar-drift` (36px of vertical travel, ease-in-out, alternate). Periods and phases vary per drawing. Hidden under forced colours. Static under reduced motion. Between 640 and 1359px the hero drawings sit in the lower corners, clear of the text. | `homepage.spec.ts`: "margin ASCII is faint but visible, decorative and shown from 640px up", "the ASCII art drifts unless reduced motion is requested" |
| Footer wordmark | `FooterWordmark.tsx` | Faint base; a brighter copy shows through a 280px radial mask at the pointer. Yellow glow in light mode. Never takes pointer input. | `homepage.spec.ts`: "the footer wordmark is decorative and never takes pointer input" |
| Docs tab | `DocsTab.tsx`, `home.css` | Fixed to the bottom edge, right of the page, linking to `/docs/start`. Borders 2/4/4/2px, growing to a 6px bottom on hover. Retracts while the page scrolls down, on screens 1420px and narrower. | `homepage.spec.ts`: "the docs tag is Pixl's bottom tab: pinned to the bottom edge, 2/4/4/2 borders that grow on hover" |
| Level markers and cards | `LevelsAndRewards.tsx` | Medal entrance in sequence; the delays start at the second marker. | — |
| Hover on cards | `home.css` | The desktop slide and hard shadow sit inside `(hover: hover)`. A touch tap leaves no stuck state. | — |
| Depth darkness | `depth-dark.css` | See above. | `depth-darkness.spec.ts` |

The owner's switches (`Accessibility.tsx`) include "Reduce motion", "Hide background grid" and "Hide extra markings". Reduce motion and the device's reduced-motion setting turn off the hero entrance, the reveals, the stagger, the scrambles, the corner lean and the drift. Hide background grid removes the engineering-paper grid. Hide extra markings removes stamps, side labels, the footer wordmark and depth lighting.

### Specified but not built

These were specified in the Docs Tag and Community Era refresh. The code on this base does not have them.

- **Docs tab nudge.** A one-shot 2px upward nudge on first appearance, replayed on hover and focus, and a `translateY(-2px)` on hover. The tab currently has the border growth and a 150ms transform transition only.
- **Era technical timeline.** Three stages (01 PROPOSE, 02 BUILD, 03 ADVANCE) and an evidence plate (ERA POINTS, TRACK XP, +10% PLANNED). The code shows three cards instead: "Next technical theme", "Era Points" and "Ore bonus". **[owner: confirm]** whether the timeline is still wanted, or the cards stay.

## Entrance, shift stamp and console greeting

Small, earned surprises that reuse the site's own signage, so none of them reads as a game layer.

- **Marker pass entrance** (`MineEntrance.tsx`, `entrance-script.ts`, `entrance.css`). On the first homepage load in a tab, one depth-marker band (dashed rules and hatching, no numeral or text) sweeps from above the viewport to below it in 520ms. The part of the page the band has not reached sits under a shade that travels with it, so the page stays readable. It plays only when all of these hold: motion is allowed, no contrast mode is on, Hide extra markings is off, the path is `/` with no hash, the navigation is a fresh load (not reload or back/forward), and the tab has not played it yet (`sessionStorage` key `loadout-mine-entered`). One pure function, `shouldEnter`, decides this; the pre-paint script inlines its source, so the tests and the page share one rule. A 900ms failsafe in the pre-paint script clears the attribute. Reduced motion, contrast modes, other paths and no JavaScript: it never plays.
- **Shift stamp** (`ShiftStamp.tsx`, `home/secret-code.ts`). Either the Konami sequence (↑ ↑ ↓ ↓ ← → ← → B A, case-insensitive) or five taps on the header logo within 3 seconds. The logo still links to `#top`. The keyboard sequence is ignored in text fields, with Ctrl, Meta or Alt held, on repeated keys, and while a dialog is open. It does not prevent default, so arrows still scroll. The stamp reads "GLÜCK AUF" with "★ SCHICHT ★" under it (`lang="de"`), in the footer stamp's ink style. It presses in over 300ms, stays about 3.8s, and dismisses on Escape, any click or the timer. It takes no pointer input and no focus, is `aria-hidden`, and a visually hidden status region announces "Glück auf!". Reduced motion: it appears with no movement. Hide extra markings: it never appears and nothing is announced.
- **Console greeting** (`ConsoleGreeting.tsx`). One `console.info` per page load on the homepage: "Glück auf! You found the shaft.", a line pointing to the Docs and the public code, and the Konami hint. No status, no staff or personal detail, and nothing on screen.

The name lines on the 404 (for example `/orry`, `/goose`, `/hannes`) are part of the 404 record, not this one: see [site-navigation-record.md](site-navigation-record.md).

## Levels and Toolbelt

Both sheets use one paper definition. `home.css` writes the stock, edge, shadow, compartments, headings, rows, slots and the contrast and forced-colours fallbacks once, under `:is(#progression, #toolbelt)`, with the class names `lv-sheet`, `lv-box`, `lv-heading` and `lv-slot`. There is no separate Toolbelt sheet file.

- **Levels** (`#progression`): the six stops (LV.5, LV.8, LV.11, LV.15, LV.18, LV.20) on a rail with 64px requisition medals and ink arrows. No track level bar and no end labels. Compartment heading "What you save". Four rows: "Your level", "Field Requisition", "Most you can save", "At checkout". The lead and the line under the stops explain a Requisition as "a one-use savings ticket".
- **Toolbelt** (`#toolbelt`): h2 and lead on the page ground, then one sheet at the Levels width, then two flat sunk compartments. Four steps as ink-edged slots, two by two from 701 to 1024px and one column at 700px and below. The rewards compartment has the Ore gem in a 64px slot beside "Rewards", two rows as `dl.facts`, and "Working numbers. Nothing is paid yet." at the foot.
- **Reading size 150 and 200**: the rows of both sheets stack, label over value, at any width.
- **Forced colours and high contrast**: no decorative edge; a 1px current-colour border; filled cells and arrows take system colours.
- **Do not redraw the Toolbelt as a tile or a belt.** Two redraws were tried after the sheet version and rejected by the owner ("seems AI"): flat 1px tiles with ink step badges, and a CSS-only miner's belt with hanging pouches. The Toolbelt stays as the Levels-sheet version above.

Not on the page: a Track-level bar, per-level hours, a "Hours to next level" value, the General and Flagship requisition medals, track colours in the levels section, and the slot count ("N of M slots in use"). The slot count is an open owner question. The cap of 2 is not stated publicly, so no slot count is drawn. **[owner: confirm]**

## Words the owner has not settled

From the proposals in the Oct to Dec briefs (removed; see git history). None are built; the current copy stays until the owner decides:

- the Era bonus number and worked example (the code says "Ore bonus", "planned", no number beyond the copy)
- "your rates start low"
- the Requisition and Flagship wording in the levels section
- the Toolbelt "25 approved hours" wording
- "RSVP NOW" above "Not open yet"
- the headline
- the hero margin note "Build / Learn / Ship / Together"
- shortening the origin column in "Where LOADOUT comes from"
- the Field Zine paper sheets and the one-sided hero
- the mole's walking area, and the layer of the Docs tab above the mole (a craft critique suggests z 26)
- whether a slot count belongs on the public Toolbelt
- whether the Era technical timeline is built (see above)

## Responsive and accessibility

- Breakpoints checked: 1440, 834, 390 and 320 wide, in both themes, with no sideways scroll. The hero status line is 14px from 701px, 13px on phones and 12px at 370px and below, so it stays a row clear of the docs tab.
- The 12 Dec pass raised the homepage's small labels to 12px. The nav links stay at 11px (documented owner decision). The sizes were not re-measured for this record.
- The nav RSVP is the quiet paper button while the hero button is on screen, and the filled plate once the hero button has left. The label and link do not change. The quiet state is ink on paper.
- Headings: one `h1` (hero), `h2` per section, `h3` for the cards.
- Touch: no pointer effects. Corners and the wordmark stay still and aria-hidden.
- Decorative art (ASCII, depth labels, corners, wordmark, the stamp) is `aria-hidden` and ignores the pointer. Real text is never replaced by a scramble: the name stays in the DOM, and the lettered copy is `aria-hidden` where it is used.
- The homepage has one filled primary button on the first screen in both themes.

## Tests that exercise this page

- `homepage.spec.ts`: the sections and anchors, the hero, the corners, the scrambles, the docs tab, the depth numerals, the reveals, the ASCII drift, the footer wordmark, the dark palette.
- `depth-darkness.spec.ts`: the scroll-driven shade.
- `accessibility.spec.ts`: axe on desktop and mobile, the contrast and the display switches.
- `copy-truth.test.ts`: the owner decisions above.
- `design-debt`: the count of design-debt items must not rise.

## Open questions

1. Era section: keep three cards, or build the technical timeline and evidence plate. **[owner: confirm]**
2. Docs tab: build the one-shot nudge and hover lift, or keep the border growth alone. **[owner: confirm]**
3. Slot count in the Toolbelt: public or hidden. **[owner: confirm]**
4. Words in the list above. **[owner: confirm]**
