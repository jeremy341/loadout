# LOADOUT design system

**Status:** Current visual authority for the homepage and the Docs, and for participant platform behaviour. The participant platform's theme (colour, type, surfaces, page background, page structure and ornaments) is [Field Zine](ui-theme.md), which wins where the two differ. Updated against `apps/landing` on 2026-12-03. Product facts stay in the canonical plans; this file defines presentation only.

**Source of truth.** When this file and the code disagree, fix both in the same change:

- Homepage tokens and layout: `apps/landing/app/home.css`
- Docs tokens and layout: `apps/landing/app/docs.css`
- Fonts: `apps/landing/app/layout.tsx`, `apps/landing/app/docs/layout.tsx`, and the files in `apps/landing/public/fonts/`
- Grain: `apps/landing/app/grain.css` and `apps/landing/app/_components/NoiseGrain.tsx`
- Icons: `apps/landing/app/_components/home/art.ts` and `apps/landing/public/loadout/sprites/`

## Identity

LOADOUT looks like an industrial field manual for builders: an engineering-paper grid, depth markers down a mine section, pixel display type, and one accent per theme. It is plain and factual. It should not look like a game, a generic SaaS page or a glass dashboard. The signed-in participant platform takes its look from the sponsor zine instead: paper sheets, pixel headlines and blunt figures ([Field Zine](ui-theme.md)).

## Themes

- Two themes from one switch. Dark graphite is the default; light is one palette everywhere (owner, 3 December 2026): a beige page (`#DDD3BF`), cream paper surfaces (`#FBF3E4`), a second paper tone (`#EEE5D5`), ink and rust. The participant platform adds the wavy sheets and page shade.
- On the homepage the switch is the hidden checkbox `#theme`. On the Docs it is the shared `ThemeSwitch`. Both store the choice in `localStorage`.
- Both themes must pass the same checks: contrast, focus and reduced motion.
- Shared display preferences live in `app/_components/display-preferences.ts`. The normal appearance remains the default. A persistent Accessibility tab and footer links open a native settings dialog. On the homepage, the tab sits below the navbar on the left. In Docs above 820px the tab docks in the directory header, under the brand, so it cannot cover the guide links; on phones and tablets it waits off-screen (the Guides drawer, the page footer and keyboard focus reach Accessibility). Enlarged text or wider spacing docks it in the directory header at every width. The homepage hero's top-left coordinates marking sits 56px from the left edge so the tab never covers it, and the markings are hidden on screens under 380px wide or 500px tall, where they meet the badge and title. The visitor Review Queue carries the tab in its header row. Docs tables become one labelled block per row on phones and at 150/200% reading size (the renderer sets `data-label` and table roles), so no word breaks inside a narrow cell. Wherever it would sit on content it retracts while scrolling down and returns near the top, on scroll-up or keyboard focus: the homepage Accessibility tab at 1100px and below, and the homepage Docs tab at 1420px and below, which also returns at the page bottom. The page does not reserve a gutter for either. With 150/200% reading size on phones, floating shortcuts move out of reading copy: Accessibility remains reachable from the menu or keyboard focus, and the Docs shortcut sits in normal page flow. The homepage mobile menu and Docs Guides drawer also link to Accessibility. `/accessibility` supplies a full-page fallback and support statement. Color-vision palettes (Standard by default, Protanopia, Deuteranopia, Tritanopia and Achromatopsia), Phantom Sans typography (off by default), reading size up to 200%, wider spacing, larger controls, stronger contrast, system cursor, text-link underlines, Reduce motion, independent decoration choices and native scrolling are optional and persist when storage is available. Grain offers Animated, Still and Off, migrating the former Hide grain choice. Reduced motion and the OS `prefers-contrast: more` setting are honored automatically; Hide background grid, Hide ASCII drawings, Ambient koi (off by default, platform only), Hide mascot and Hide extra markings are separate choices; Hide ASCII drawings always turns the koi off. Grain remains independent; hiding the mascot stops its engine and hiding ASCII stops its pointer effects. Saved Simplify decoration choices migrate to these controls and can be reversed independently. Appearance, Reading and Effects use ruled native disclosures in the modal and on narrow screens. Above 820px the default accessibility page uses a vertical category rail and one labelled settings panel, with arrow-key, Home and End navigation. Enlarged text or wider spacing switches to full-width horizontal categories with Left/Right keys, avoiding broken labels and a narrow settings column. Its compact header aligns the title with Back; a help row and expandable accessibility statement sit below the settings. The color-vision selector and squared switches and radio controls are shared by the dialog and fallback page. Close stays in the fixed dialog header while the controls scroll. At larger text sizes or with wider spacing, settings rows put the title and switch above a full-width description; choices wrap into a grid. On narrow screens with 150/200% text, the visible modal title is shortened to Settings while its accessible name remains Accessibility settings. Homepage grids reduce their column count and Docs moves its contents rail into the article before the reading column becomes cramped. These opt-in layouts live in app/preference-layout.css. Enlarged phone reading layouts keep the one-row navbar, use a full-width left-aligned hero lead with a shorter equivalent introduction, and keep the selected text size and spacing. Short landscape dialogs remove decorative header copy to leave room for usable controls. Reset changes only display preferences. The shortcut follows the skip link in keyboard order, and the dialog closes with Escape, Close or a complete outside click, returning focus to its opener. The theme checkbox remains beside its visible navbar/sidebar label in keyboard order.

## Colour

### Homepage

| Token | Dark (default) | Light | Use |
| --- | --- | --- | --- |
| Canvas `--bg` | `#222627` | `#DDD3BF` | Page background |
| Text `--fg` | `#E9EBE7` | `#1A1714` | Text, rules and outlines |
| Muted `--mut` | `#A7AEAB` | `#463F34` | Secondary text and labels |
| Accent `--ac` | `#5E9EF4` blue | `#C4491F` rust | Logo, links and markers |
| Accent text `--acf` | `#16191A` | `#FBF3E4` | Text on the accent |
| Surfaces `--pl1`, `--pl2` | `#2C3132` | `#FBF3E4`, `#EEE5D5` | Cards, panels and track plates |
| Card outline (dark) | `rgba(233, 235, 231, .22)` | the rule colour | Card and panel edges |
| Secondary `--hl` | `#6FC2BB` teal | not set | Dark only: links, list markers, corner marks and text selection |
| Primary button | blue with `#16191A` text | yellow `#E3C26B` with ink text and a 1px ink border | RSVP and the main actions |

- In light mode the yellow button is the primary action, and rust marks links and small accents. Keep rust to small details.
- In dark mode the icons are turned blue (see Icons). In light mode they show as drawn.
- The homepage cursor is a pixel arrow with a pointing hand for links, in the same two colours (`app/cursor.css`): blue fill in dark mode, yellow in light mode, fine pointers only. The homepage settings modal and shortcut use the same cursor, including nested labels and controls. Use system cursor restores native pointers; forced colors and coarse pointers stay native. The Docs and the 404 page keep the system cursor. A pixel Maulwurf mascot in a miner's helmet (`app/_components/mole/`, `.ulpi/design/mole-record.md`) turns up at the bottom of the homepage now and then; it can be petted, picked up and annoyed, and the footer button hides it for good. It is the same in both themes and is decoration only.
- No blue or purple glow, gradients or glass as decoration.

### Docs

| Token | Dark | Light |
| --- | --- | --- |
| Canvas `--bg` | `#222627` | `#DDD3BF` |
| Text `--fg` | `#E9EBE7` | `#1A1714` |
| Muted `--mut` | `#A7AEAB` | `#6B6354` |
| Body secondary `--dim` | `#B4BBB8` | `#4F4739` |
| Accent `--ac` | `#5E9EF4` blue | `#E3C26B` yellow |
| Accent text `--acf` | `#16191A` | `#1A1714` |
| Secondary `--hl` | `#6FC2BB` teal | `#C4491F` rust |
| Panels `--panel`, `--panel-2` | `#2C3132`, `#373D3E` | `#FBF3E4`, `#EEE5D5` |
| Stroke `--stroke` | `#4A5254` | `#1A1714` |
| Hard shadow `--drop` | `4px 4px 0 #0C0E0E` | `4px 4px 0 #1A1714` |

The homepage and the Docs choose their accents differently in light mode, on purpose: the Docs use yellow for active items, while the homepage uses yellow for buttons and rust for links.

## Typography

Track and process-card titles are semantic h3 headings with the existing `.cn` typography. `semantics.css` resets heading margins to match their former div layout; heading semantics must not change the visible design.

| Role | Font | Where |
| --- | --- | --- |
| Wordmark | Jersey 10 (`--font-display`) | The LOADOUT logo text, the nav logo (36px) and the Docs brand |
| Numerals | Jersey 10 (`--font-display`) | The worked-example readout and the Ore figures on the planned prize cards, where digits must read at small sizes |
| Headings | Pixelify Sans 400 to 700 (`--font-pixel`) | Homepage headings and card titles. Docs h1 46px/700, h2 30px/600, h3 14px uppercase/600 |
| Buttons | Pixelify Sans | Homepage buttons (the hero and nav buttons were checked) |
| Body and lead | IBM Plex Mono 400 and 600 (`--font-ui`) | Homepage body text, leads, notes, nav links (11px), hero side labels (14px) and depth markers |
| Labels | DotGothic16 (`--font-dot`) | Small homepage labels such as card labels, chips, tags and FAQ questions, at 12px or more. It also set the ruler numbers until the rulers were removed in #80 (`ae29162c`) |
| ASCII art | JetBrains Mono (`--font-mono-art`) | ASCII fields, loaded through `next/font/google` |
| Docs body | IBM Plex Mono 400 and 600 (`--font-ui`; `--pf-font-ui` inside the platform), the same reading face as the platform body. Docs headings use the pixel face, as the dashboard does. Docs code is set in the same face. | The Docs, both the public layout and the Docs inside the platform. Poppins is no longer loaded. |
| Optional readable mode | Phantom Sans | Loaded locally only when the visitor enables the font preference |

Rules:

- On the homepage and the Docs, pixel fonts are for signage: headings, buttons and the wordmark, and IBM Plex Mono is for reading. The participant platform follows the roles in Participant platform roles below instead. Do not set two pixel fonts in one heading.
- The optional Phantom Sans setting applies the readable and display font stacks to all site text and controls. The default font setting remains unchanged and ASCII illustration stays monospaced.
- Homepage section headings are pixel, uppercase, 44px on desktop. Leads are 16px with a 1.65 line height, centred under the heading and no wider than 720px.
- Essential body copy is 16px on the homepage and the Docs, and 15px on the participant platform (Participant platform roles, below). Do not shrink it further to fit.
- Fonts are self-hosted, except JetBrains Mono, which loads through `next/font/google` without a preload, with `display: swap`. DotGothic16 is in `app/dot-font.css` with only its Latin letters, ←, → and ★; add a file there to use another sign.
- The scramble on the hero title measures its letters only after the pixel font has loaded.
- `PixelifySans.ttf` is a patched copy of the stock font: the capital C and the lowercase c have a wider opening, because in the stock font a C differs from an O only by a one-pixel notch that shrinks to a hairline in the bold weights ("ROCK" read "ROOK"). The patch also empties the standard ligature rules for fi, fl, ff, ffi and ffl, because the joined "fi" reads as a capital A; browsers apply those rules by default, so no CSS has to turn ligatures off. Nothing else in the font changed, and the advance widths are identical, so no text reflows. The stock font and the script that makes the patched one are in `assets/editable/fonts/` (brief: `.ulpi/design/brand-and-type-record.md`). Regenerate with `python assets/editable/fonts/patch-pixelify-c.py` and check with `--check`.

### Participant platform roles

The table above is the homepage and the Docs. The signed-in platform has its own three roles and a fourth for the wordmark (27 Nov 2026 workbench pass P0d; owner decisions D3, D6 and D10). The tokens are set on `.pf` in `platform.css`, so the homepage and the Docs are unchanged.

| Role | Token | Face | Where |
| --- | --- | --- | --- |
| Reading | `--pf-font-ui` | IBM Plex Mono (the existing `--font-ui`) | Body copy, forms, dialogs, settings, shop copy, labels and lists |
| Data | `--pf-font-mono` | IBM Plex Mono 400 and 600 (the existing `--font-ui`) | Ids, dates and times, Ore and hour figures, counts, ledger rows, repo and URL strings, status metadata and code |
| Display | `--pf-font-display` | Pixelify Sans (patched C, `--font-pixel`) | Page titles and sheet headings (700), buttons, tabs, sidebar links, the level and track stamps and the project plate letters. Only the family is set, so sizes and weights stay with the components (rule at the end of `styles/platform/base.css`) |
| Figures and wordmark text | `--pf-font-wordmark` | Jersey 10 (`--font-display`) | Big figures (`pf-z-figure`) and the text wordmark |

- Type scale tokens, each `calc(Npx * var(--reading-scale, 1))` so the reading-size setting still scales them and nested text does not compound: `--pf-text-12`, `-14`, `-16`, `-18`, `-22`, `-28`, `-36`. 12 is the floor (status pills, table column headers and chart axis labels), 14 is labels and metadata, 16 is buttons, tabs and form controls, and 18 to 36 are headings and figures. Body text has its own token, `--pf-text-body`, 15px (owner, 5 December 2026), set on the shell, the focus frame and sign-in; Docs keep 16px.
- Spacing scale tokens (multiples of 4): `--pf-space-1` to `--pf-space-8` = 4, 8, 12, 16, 24, 32, 48, 64. New platform CSS uses these instead of loose values.
- Weights: 400 body, 500 labels and tabs, 600 buttons and the current item, 700 for pixel page titles and sheet headings only.
- Platform text is sentence case. There are no letter-spaced capitals; the one exception is table column headers (`th`), 12px capitals with 0.04em tracking. DotGothic16 is not used by any platform stylesheet; it and JetBrains Mono stay in the root layout for the homepage, the Docs and the shared Accessibility dialog. Page titles are in the pixel face at 34px, 44px from 700px. Big figures (balances, hours, stat rows) are Jersey 10 (`pf-z-figure`); figures in rows and tables stay IBM Plex Mono.
- The optional Phantom Sans preference still wins: it replaces the legacy `--font-ui`, `--font-pixel` and `--font-display` stacks on `html`, and the platform tokens read them (the UI token has its own `html[data-phantom-sans="true"] .pf` rule), so every role becomes Phantom Sans, as before. The reviewer site reuses a few `.pf` rules and overrides the legacy stacks with Geist.

## Layout

- Homepage content sits in a centre column 1080px wide. Section padding is set per breakpoint in `home.css`; change it there.
- Spacing uses multiples of 4px.
- The participant platform (and the Docs inside it) reserves no rail or gutter for the Accessibility tab: the fixed edge tab is not drawn there (22 Nov 2026 workbench pass; the sidebar is in `.ulpi/design/platform-shell.md`). Settings, Display opens the same dialog. From 900px the rail is 232px (`--pf-side-w`; wider at reading sizes 150 and 200) and the page uses the rest; below 900px there is a top bar and a bottom bar, and the page has its normal 16px padding. The wizard frame has 16px side padding. The visitor Review Queue, the homepage and the public Docs keep the fixed tab as described under Display preferences. Participant pages use two content widths from `shell.css`/`platform.css`: `--pf-wide` (1080px, the page grid) and `--pf-narrow` (760px, reading columns). Work screens are static: no koi or other ambient ASCII is mounted on them (see ASCII art and Motion). The koi are an opt-in display preference (`KoiPond.tsx`, off by default).
- The public Docs use a boxed 300px sidebar, a reading column and a contents rail. Each H2 section of an article is one cut-paper sheet with the platform's wavy edge. Inside the platform the Docs use the dashboard's rail with the guide list scrolling inside it, and an "On this page" column beside the article.
- Breakpoints in use are 360, 370, 560, 639, 640, 700, 800, 820, 900, 1024, 1080, 1100, 1359, 1360 and 1420px. Use the nearest existing breakpoint before adding one. The browser suite checks 320, 390, 471, 700, 900 and 1440px, and checks for horizontal scroll.

## Surfaces, borders and controls

This list is the homepage and the Docs. Participant surfaces are in [Field Zine](ui-theme.md): sheets instead of outlined cards, one soft shadow, no hover lift on cards. Square corners, 44px targets and the focus rule hold everywhere.

- Corners are square. A few small details use a 2px or 3px radius, and the theme knob is round.
- Cards and panels have a 1px outline. Docs controls use a 2px border with a 4px right and bottom edge, which lifts on hover.
- With a mouse, cards slide up-left on hover with a 4px offset shadow and sink 1px on press. Every card hover rule sits inside `@media (hover: hover)`, so a tap on a touch screen never leaves a card lifted. Do not use blurred elevation.
- Primary homepage buttons are at least 52px tall, with 36px side padding, uppercase text and 0.1em letter spacing.
- Touch targets are at least 44px for primary controls.
- At normal text settings, the phone navbar keeps the full logo, menu, theme chooser and RSVP on one row across 320–430px phone widths. It uses an 8px outer inset and compact horizontal spacing; the wordmark scales from 26px at 320px to 31px at 390px. Controls remain at least 44px tall. Increased text size or spacing can reflow the bar, and the hero reserves space based on its measured height.
- Focus is a visible `:focus-visible` outline in the accent colour, offset 2 to 3px. Never remove it.

## Depth markers

- A depth marker divides two sections: two dashed rules over a hatched band, with the depth numeral on the left (for example "−300 M") and a label on the right in Jersey 10, the wordmark face (for example "1. SOHLE / LEVELS & REWARDS", up to 44px on desktop, down to 28px on tablets and 20px on phones). Both the numeral and label use text-clipped backgrounds, leaving the hatching visible behind them without a solid plate.
- The hatching, the numeral and the label are faint at rest: the hatching at 6% of the rule colour, the numeral and label at 3% of the text colour. Within 150px of the pointer they light to the glow colour: blue in dark mode at 60%, amber-red `#D9661F` in light mode at 85%, for the deepest marker. Deeper markers light more strongly: `DepthGlow` sets `--depth-light` on each marker from its numeral, from 40% of that strength at the shallowest to 100% at the deepest. The glow runs only on devices with a fine pointer (`hover: hover` and `pointer: fine`); touch screens (`hover: none` or `pointer: coarse`) instead rest the numeral and label in the muted text colour (`--mut`, at least 3:1 in both themes), so the depth reads without a lamp. The rules are `DepthGlow` and the `.home .pit` rules in `home.css`.
- The homepage has no rulers and no depth navigation rail or section picker: they were removed in #80 (`ae29162c`). Section links are the six anchors in the nav bar (Tracks, How it works, Toolbelt, Prizes, Levels, FAQ). The depth markers between sections are decoration and do not show live program progress.
- The homepage gets darker the deeper you scroll (`app/depth-dark.css`; the homepage motion rules are in `.ulpi/design/homepage.md`). One fixed, `aria-hidden` layer behind the content follows the scroll position through a CSS scroll-driven animation: nothing at the top, the full shade at the footer. In the dark theme the shade ends near the 404's black (`#0e1112`) with a darker rim; in the light theme the paper stays and only the rim deepens. It darkens the backdrop, never the text or the cards. A browser without scroll-driven animations shows the page as before. The 404, the cave-in page and the Docs do not use it.

## Grain and paper

- The film grain is one full-screen canvas (`NoiseGrain`) at opacity 0.33 (`grain.css`). It is redrawn every 100ms from a 512px noise tile and never takes pointer input.
- Under reduced motion the grain draws one still frame.
- On the homepage the grain is the only texture; do not add paper images or gradients there. The Docs add their paper sheets and the engineering page behind them (`app/docs.css`, `app/docs/docs-embedded.css`). The participant platform also has hand-cut paper sheets and one page layer (shade, gold glow, 24px grid), as defined in [Field Zine](ui-theme.md).

## Corner brackets

- Section headings (`.home .sect > .h2`) carry four registration marks: 16 pixels long, 2 pixels thick, in the ink colour (`--fg`), just outside the heading's text. The heading box is `fit-content`, so the marks hug the text and the layout does not move.
- The hero frame uses the same ink corners. The hero buttons use the magnetic version (`MagneticCorners`): accent-coloured, they open and lean toward a fine pointer within 40 pixels. Touch and reduced motion get the static marks.
- Do not add marks to cards, nested panels or every button. The marks are a heading device: one per section.

## Logo

- The mark is a miner's helmet from the one-bit icon pack (the owner confirmed it can be used) on an octagon plate, 24 by 24 pixels (`Logo.tsx`). It is drawn as four SVG paths and shown at 24 pixels, so each mark pixel is one site pixel. Beside it the name is real text in Jersey 10.
- The participant sidebar and top bar show the wordmark as real text in Jersey 10, as the homepage does (owner, 3 December 2026); see [Field Zine](ui-theme.md).
- The plate is the theme's accent (`--logo-bg`), the outline is ink (`--logo-fg`) and the helmet is the paper colour (`--logo-fill`: `--fg` in dark mode, `#FBF3E4` in light mode).
- On hover, with a fine pointer and no reduced-motion request, the helmet's lamp blinks once. Nothing else moves.
- The main mark is the L of the owner's silver pixel wordmark (19 Dec 2026): the favicon (`icon.svg`) and the mark beside the name in the top bar, footer, Docs and sign-in (`Logo.tsx`). The Apple touch icon (`apple-icon.png`) still uses the miner's helmet mark. The 1200 by 630 share images (`opengraph-image.jpg`; Next.js reuses it for the Twitter card) preserve main's original background, blue label, grain/grid, corner marks, rulers and depth strip. The helmet is removed from the card; the owner's silver wordmark with dirt-colored details is enlarged and centered, with Jersey 10 tagline and track names below. The depth-strip readout is softened to keep the wordmark first in the hierarchy. Keep the file under 300 KB. Source assets and the repeatable export script are in `assets/editable/logo/`; the scoped brief is `.ulpi/design/brand-and-type-record.md`.

## Error pages

- An unknown address and an unknown docs page share one 404 (`app/not-found.tsx`); a failed render shows the cave-in page (`app/error.tsx`). Both are one screen with nothing to scroll: the hero's tag, title, copy and buttons (no corner brackets) over a page-sized depth marker. The depth numeral sits behind the copy (`−1404 M`, deeper than the deepest homepage marker; the cave-in page is at `−500 M`), ore flecks sit at the edges, and the rim is dark. The dark theme is near black (`#0e1112`) on these pages, so the lamp is the only light.
- Inside the app the 404 is an empty slot, centred in the page: a large "404", "Page not found", one line and the way back, with no drawing.
- The 404 says the requested path, offers "Back to the surface" and "Read the guides", sends a real 404 status and `noindex`. The cave-in page has a "Try again" button. A few names (`/orry`, `/mole`, `/goose`, `/duck`, `/hannes`, `/jerry`, `/dig`, `/shaft`; `rock-bottom-names.ts`) swap the 404's second sentence for a line of their own, built only from facts in the characters Doc, with a text link to that Doc where it has a section.
- Exception to the type roles: on these pages the tag, title and buttons are set in Jersey 10 (the wordmark face), not Pixelify Sans. It was chosen when Pixelify's C closed into an O ("ROOK BOTTOM"; the C is open now), and Jersey also keeps the E, Z and 0 distinct in the small tag, where Pixelify's read as a backwards 3, a 2 and an O. Everything else on these pages follows the usual roles.
- The miner's lamp is the depth glow at a larger radius (300 px, 190 px on phones). It starts in the middle of the page, follows a fine pointer, and sways gently on touch screens. When the page opens the numeral falls from `−0 M` to its depth (1.8 s, speeding up), lands with one thud and fades back to 3% ink, and the title glitches for about a third of a second (a tear and a split into the accent and paper colours) then again every 8 seconds. Reduced motion shows the final depth at once, keeps the lamp still and never glitches.

## Icons

- Icons are 32 by 32 transparent pixel PNGs in `apps/landing/public/loadout/sprites/`, with ink outlines and a yellow fill. They render with `image-rendering: pixelated`. Never smooth or filter the files.
- The homepage uses them as SVG symbols defined in `art.ts` (`ICON_SPRITE`). To add an icon, add its name to `SPRITE_NAMES` and add its PNG.
- In dark mode the icons are turned blue by a CSS hue rotation (`hue-rotate(170deg) saturate(.95)`). In light mode they show as drawn.
- The Ore currency icon (`ore.png`, the gem) nudges on its card. The owner's original `bolt.svg` is not shown anywhere and stays unchanged.
- The abandoned hero workshop background and its scenery art were removed on 2026-10-20. `bolt.svg` remains unchanged.

## ASCII art

- Decorative ASCII fields (`AsciiField`) use JetBrains Mono. Each has a faint base layer and a brighter copy that is revealed around the pointer.
- The art floats through 36px of vertical travel. Each drawing has its own 8 to 10.7 second period per direction and a negative phase offset; initial directions are mixed so the drawings do not move in sync. Both layers move together, and the animation stops under reduced motion (record: `.ulpi/design/homepage.md`).
- Fields are `aria-hidden`, do not take pointer input in sections, and are hidden on small screens.
- Policy for the participant platform: no ambient ASCII on work screens (Projects, project pages, Ship, the journal writer, Settings, Ledger, Shop, Orders, Expeditions, Explore, Community, Review Queue, sign-in, and the new-project wizard, including repeat runs). ASCII and koi live in `KoiPond.tsx` and the other brand components only, and may appear only in these moments: the first empty Projects state (static), the first approved ship (one-time), a track level-up (one-time), the Profile showcase (static), and the opt-in "Ambient koi" preference. The Ambient koi preference (Effects in the display settings, `ambientKoi`, off by default) mounts the vendored MIT ascii-koi pond behind platform pages. The engine script (`/vendor/ascii-koi/pond.js`) is requested only while it is on; with it off there is no koi canvas and no script request. The koi fade to a ghost under the sidebar and each page block, never over words, and stay still under reduced motion. Hide ASCII drawings hides every other ASCII drawing and forces the koi off. Saved Hide ASCII or Simplify decoration choices never turn the koi on.

## Motion

- Easing is `cubic-bezier(.22, 1, .36, 1)` (`--ease`). Nothing bounces.
- Selection moves instead of jumping (`components/ui/SlidingPill.tsx`, brief `.ulpi/design/site-motion.md`): tab strips and view segments, the reviewer sidebar, the homepage nav (the section in view, `aria-current="location"`) and the public Docs sidebar and contents. The participant rail and bottom bar switch at once. The indicator takes each surface's own look and moves in 260ms; its width and height may change with it. Filter choices switch at once. Dialogs and menus enter in 180ms and leave in 130ms (leaving only where the browser supports it), a theme change by pointer crossfades in 220ms, and reviewer navigation shows a progress bar under the top bar while the next page loads. All of it is immediate under reduced motion and Reduce motion.
- On the participant platform, work screens carry no idle ambient motion. Ambient loops belong to brand components and the opt-in Ambient koi preference only; motion elsewhere is feedback, spatial transitions and one-time celebrations. The sole decorative exception is the hover-only sheet boil: discrete shifts of the original 4px edge mask, with no transform or shadow change, disabled on touch and under motion/contrast preferences ([Field Zine](ui-theme.md), Motion).
- Hero entrance: the title drops and scales from 85% to 100% over 800ms, and the badge and copy follow. The title scrambles while it settles, and each letter takes its real place.
- Marker pass (homepage entrance): on the first homepage load in a tab, one depth-marker band (dashed rule, hatching, dashed rule; no numeral or text) sweeps down the screen once in 520ms, with a light shade under it that uncovers the page from the top. It runs alongside the hero entrance, covers nothing, takes no pointer events and is decided before the first paint (`entrance-script.ts`, `mine-entrance.css`): never on a reload, a back/forward visit, a hash link or any other route, and never under reduced motion, Reduce motion, contrast modes, forced colours or Hide extra markings. Record: `.ulpi/design/homepage.md` (entrance).
- Sections and cards reveal as they enter the view.
- The hero facts scramble on hover.
- The navigation hides on scroll down and returns on scroll up. Smooth scrolling stays under the user's control.
- Easter eggs are hidden until triggered, end by themselves, never take focus or block the page, carry no number, date, prize or claim, and store nothing. The homepage has one: ↑ ↑ ↓ ↓ ← → ← → B A (keys typed in fields ignored) or five taps on the header logo within 3 seconds presses a "Glück auf" stamp in the footer stamp's ink onto the middle of the screen for about 4 seconds; a status region announces it, Escape or a click ends it, Reduce motion keeps it still and Hide extra markings turns it off. The homepage and public Docs also print a short greeting with the code in the developer console.
- Under `prefers-reduced-motion: reduce`, entrances, reveals, scrambles, the ASCII drift, nudges and smooth scrolling all stop. Content stays fully usable.
- The explicit Reduce motion setting also stops those effects and the prize belt while the user continues using the page. Device reduced motion is always respected. With both preferences off, the existing effects continue unchanged.

## Accessibility

- The browser suites run axe checks on the homepage, the Docs and the participant platform (`e2e/homepage.spec.ts`, `e2e/docs.spec.ts` and `e2e/platform.spec.ts`). A new colour must pass them in both themes.
- The real text is always in the page. Scrambled letters are decorative, and the heading keeps its real text as its accessible name while it runs.

- Grain, ASCII art and decorative icons are `aria-hidden`.
- Every control is reachable by keyboard and shows a visible focus state.

## Participant platform

### Navigation (workbench pass)

- Eight sidebar links in three labelled groups: Build (Projects, Expeditions, Docs), Crew (Explore, Community), Kit (Shop, Orders, Custom Orders). Links are sentence case with no letter-spacing, each with a decorative 16px sprite. The current link has `aria-current="page"` and one signal, an ink fill. Targets stay 44px (52px with Larger controls). From 900px this is a flush rail, 232px wide. Below it, a bottom bar holds Projects, Explore, Shop, Community and More; More opens the rest as a sheet from the bottom (scrim, inert page, focus trap, 180ms slide, no motion under reduced motion).
- The foot of the rail sits on the links' edges: the Ore balance on its own line (a link to the Ledger), then in one row the account menu (32px picture and handle; Profile, Ledger, Notifications, Orders, Referrals, Settings, Sign out; it opens beside the rail), the notifications bell with the unread count and the theme switch as equal 44px icon buttons without boxes. There is no top bar from 900px. Below 900px Ore and the bell are in a slim top bar with the wordmark, and the account links and theme are in the More sheet.
- Shop is a section with a tab row (Items, Expeditions, Orders; the wishlist is a tab inside Orders). Explore has a Builders and Ideas row; Ideas is the builder idea board at `/dashboard/ideas` and keeps Explore current in the sidebar. Community has no ideas or suggestions page of its own; This Era links to the Ideas board and the old addresses redirect there. `/dashboard/expeditions` still redirects permanently.
- The core box sits under the links in the rail and the More sheet, as part of the same surface: depth in metres (1 M is 1 approved hour), a core stick by track (solid is approved, hatched is waiting for review) and the named hours, as one link to the profile. It only uses the room left under the links, drops detail as that room shrinks and, from 900px, never makes the sidebar scroll. The Docs sidebar does not have it. Record: `.ulpi/design/platform-shell.md` (sidebar).
- Display opens the shared `AccessibilityProvider` dialog (`AccessibilityButton`), with the same focus return as the tab. Focus pages (the wizard, Ship, the journal writer) and plain pages (not connected, sign-in prompt) carry the same button in their own header row.

### Focus tasks (workbench flows)

Record: `.ulpi/design/focus-and-sign-in.md`. A commitment task opens in the focus shell (`app/(platform)/dashboard/(focus)`): no sidebar, no top bar, one centred column (560px, 760px for the journal writer), a way back or a Close control, one primary action and errors at the field. `isBarePath` in `lib/platform/nav.ts` lists the addresses: New project, Ship (`/dashboard/projects/[id]/ship`) and the journal writer (new and edit). Sign-in has its own frame with the same rules.

- **New project.** One flow of five steps for every builder (track, idea, name, links or build files, check), as a full-screen room: one short progress line per step, numbered and named, with Close, a plain X, beside it; one question per screen as a large centred pixel headline in a 640px column in the middle of the page ground; and a footer pinned to the bottom with Back and one filled Next (Create project on the last step). Boxes are the homepage's: torn sheets for what is read, square ink with a hard shadow for what is typed in or pressed, dashed slots for what is empty. The four tracks are the homepage's tilted sheets with numbered tabs and sprites breaking the edge, four in a row from 1100px, 2x2 below and one column on phones, and a pointer click on one moves on; on the name step the project card sits below the name field, and on the last step it shows with the two addresses. No screen carries a notice that projects are public (owner, 11 Dec 2026). The four parts (Tools, Systems, Compute, Hardware) sit on the first step; the kind follows from the track. There is no lock-in sweep, hatching or registration marks: a chosen part is its own border, filled ground and the word "Selected". A browser that has made a project remembers its track in `localStorage` (read and written inside try/catch; with storage blocked nothing is picked) and opens the same steps with that track picked and labelled "Your last track"; the remembered track is not counted as typing, and a restored draft wins over it. The Hardware links step lists build files as a checklist ("Not yet" in words, the tick only for a met item), with no Lapse link; the coding-hours row is a neutral waiting row. Record: `.ulpi/design/projects.md` (create).
- **Ship.** The project page's Ship tab is an entry: the stage strip, one status line, the count of checks left and one primary link. The ship page holds the checklist, the change note and the confirmation, then a review step ("Review before you submit") before anything is sent; one primary action per step, missing pieces shown at their field. Rules and eligibility are unchanged; the server checks them again.
- **Journal writer.** One flat form on a plate: Title, Time spent, the writing box with its text toolbar, photos, the Lapse link for hardware, then Save with its state (Saving, Saved, Not saved). From 1024px the guidelines and Save stand beside the fields. Unsent text stays in sessionStorage.

The signed-in platform (`apps/landing/app/(platform)` and `app/_components/platform/`) is a third surface with its own theme, [Field Zine](ui-theme.md). Its base colour tokens live on `.pf` in `platform.css`, and its scales and zine overrides in `styles/platform/tokens.css`, and the theme is read from `html[data-display-theme]`. Every platform stylesheet reads the `--pf-*` tokens; do not add a raw colour to a page file. Records: `.ulpi/design/platform-shell.md` and the other records indexed in `.ulpi/design/README.md`.

| Token | Dark (default) | Light | Use |
| --- | --- | --- | --- |
| `--pf-bg` | `#222627` | `#E9DFC9` | Flat ground under the page layer |
| `--pf-fg` | `#E9EBE7` | `#1A1714` | Text |
| `--pf-mut` | `#A7AEAB` | `#463F34` | Secondary text |
| `--pf-ac`, `--pf-acf` | `#5E9EF4`, `#16191A` | `#E3C26B`, `#1A1714` | Accent and text on it |
| `--pf-panel`, `--pf-field` | `#2C3132`, `#3A4042` | `#F3E9D4`, `#FBFAF5` | Small boxes and controls, inputs |
| `--pf-rule`, `--pf-ln` | 22% and 6% ink | 30% and 8% ink | Outlines, grid lines |
| `--pf-field-bd` | `#8A9391` | `#6B6354` | Input and textarea borders (at least 3:1; strong contrast uses pure white/black) |
| `--pf-link`, `--pf-focus` | `#5E9EF4` | `#8A3413` | Links, focus ring |
| `--pf-state`, `--pf-state-fg` | `#5E9EF4`, `#16191A` | `#8A3413`, cream | Step, stage and ship state markers (never yellow on paper) |
| `--pf-err`, `--pf-ok` | `#FF9B8A`, `#9FD8A8` | `#8A1F1F`, `#285030` | Error and success text |
| `--pf-btn-*`, `--pf-cur-*` | accent plate | yellow plate with ink text | Primary buttons (the current sidebar link is an ink fill, not the plate) |
| `--pf-edge`, `--pf-press`, `--pf-ease` | `#0C0E0E`, 45% black, `cubic-bezier(.22, 1, .36, 1)` | `#1A1714`, 50% ink, same easing | Hard shadow, pressed state, easing |

Divergences from the homepage and the Docs (all deliberate):

- Light muted text is `#463F34`, darker than the homepage `#6B6354`, so small labels pass 4.5:1 on every paper tone and on the page.
- Light links and the focus ring are a deeper rust, `#8A3413`, not the homepage `#C4491F`. Yellow is never used as text on paper; the light current-page marker is a yellow plate with ink text.
- Light-mode state markers use `--pf-state` (rust), not the accent yellow, which was 1.08:1 on paper panels. Light track fills are Hardware `#7F5F0C`, Systems `#287262`, Tools `#2B68BA` and Compute `#C4491F`, each at least 3:1 on a sheet.
- Homepage light-mode accent text is darkened to `#842F12` (at least 5.5:1); the Docs embedded stylesheet derives its tokens from the platform palette rather than hard-coding a second set.
- Strong contrast, system contrast and the four colour-vision palettes override `--pf-*` on `.pf` (see the top of `platform.css`), so a page that reads only tokens follows them for free.
- The platform grid is 24px on a fixed page layer, and the page does not darken as you scroll.
- Feedback uses `transform` and `opacity`, except section-tab colour fades and the hover-only sheet edge phase described in [Field Zine](ui-theme.md). Nothing moves under reduced motion.
- Empty states (`EmptyState`) are a paper sheet with one plain sentence and at most one action. Loading states (`Skeleton`) copy the shape of the content and announce one `role="status"` line; `ConnectionPlaceholder` is an honest "not connected" block and disables nothing itself.

- Home (`/dashboard`; brief `.ulpi/design/platform-paper-refresh.md`) holds the next step, Ore, the saved item being worked towards and the four track levels, and nothing else. In dark the participant accent for headings, figures and tab marks is the blue `--pf-ac`, the page column is `--pf-content-max`, and the rail and phone bars are flat plates; where older figures elsewhere in these docs differ, the styles win.
- Project covers (`ProjectCover`) without a picture show the cover described in [Field Zine](ui-theme.md) (`CoverArt.tsx`, `cover-art.css`). The own project page shows no cover block when the project is locked and has no picture. Paging controls (Projects) are Button links of at least 48px with the page position between them. The profile share control is a bordered "Copy profile link" button.

Projects area (workbench stage 4; record `.ulpi/design/projects.md`): the Projects list is a PageHeader (title only), a stat row and a grid of paper cards, with no search, filters or tabs (owner, 3 December 2026) (no cover badges: one `Status` and the track as plain text, a direction arrow, no lift) with the New project tile last. There is no "Now" status line (owner, 3 December 2026). The first empty Projects state is an EmptyState with one primary action and a static ASCII lantern (`components/brand/ProjectsWelcomeArt.tsx`, aria-hidden, removed by Hide ASCII drawings). The owner project page is a header (one Status, the track as text, one primary action), the shared Tabs in state mode (`ProjectTabs`) and sheets for its sections; Delete uses the Dialog primitive. The track page is a PageHeader, the shared Tabs in link mode, the level strip on the page's one torn sheet and two openable plates to the Docs, with hours waiting for review drawn as a lighter fill, not hatching. Styles: `projects-list.css`, `project-page.css`, `tracks.css`.

Text minimums: platform body text is 15px (`--pf-text-body`, which scales with the reading-size setting; Docs keep 16px). Buttons, tabs, sidebar links and form controls stay at 16px (`--pf-text-16`). Nothing on the platform is below 12px at the default size (`--pf-text-12`, used for status pills, table column headers and chart labels); labels and metadata are 14px (the 18 Nov 2026 pass raised the older tiers, recorded in `.ulpi/design/platform-shell.md`, and the type scale in Participant platform roles replaced the loose sizes on 27 Nov 2026). Primary controls and sidebar links are at least 44px tall (48px and 52px with Larger controls).

Accessibility checks: the browser suites now run axe in three places, the homepage (`e2e/homepage.spec.ts`), the Docs (`e2e/docs.spec.ts`) and the participant platform (`e2e/platform.spec.ts`, every participant page at the checked widths in both themes, plus `e2e/redesign-shell.spec.ts` for the rail, More sheet and account menu). A new platform colour must pass all of them in both themes.

### Account area (workbench pass)

- Profile, Ledger, Settings, Notifications and Referrals use PageHeader, the shared buttons, fields, switches, tabs and callouts, and one stylesheet each (`profile.css`, `ledger.css`, `settings-api.css`, `notifications.css`, `referrals.css`). Boxes are plates (`.ulpi/design/account-plates.md`). Linked project cards keep their focus ring and direction arrow.
- Profile: the identity block (plate or picture, handle as the h1, bio, counts, the Ore figure, Edit profile and Copy profile link; Follow and Block for a visitor), then four text tabs as links (`?tab=`): Overview (Track levels and the three latest projects), Projects, Activity (the heatmap) and Toolbelt (the confirmed tools the builder equips). Only the open view is rendered. The identity block is the one torn sheet; track levels, activity and tools are plates. `?tab=journal` still goes to the bare profile. No ASCII illustration is drawn on the profile.
- Ledger: the balance is the one torn sheet, a strip with the spendable figure and the Ore icon, then Earned, Spent and Pending. Entries are one plate for each month, with a ruled group for each day, a kind filter and a pager.
- Settings: four text tabs as links, Account, Display, Privacy and data, API (`?tab=account|display|privacy|api`). The first three are rows of settings in one plate (`SettingRow`); API is the keys beside the form. Display is one button that opens the Accessibility dialog and returns focus to itself. Key and privacy actions are unchanged; errors appear at the field (the key name, the permission group) or in a callout, and the visibility switch announces "Saved.". Key and privacy actions are unchanged; errors appear at the field (the key name, the permission group) or in a callout, and the visibility switch announces "Saved.".
- Notifications: the list and the preferences (Switches) are two plates side by side.
- Referrals: a "Not open yet" tag in the lead, the five steps in one plate, then the invite link beside the list.
- The confirm dialog (`ConfirmDialog`) uses the Dialog primitive and the danger Button.

### Participant primitives (workbench pass, P1a)

The shared controls of the participant platform live in `apps/landing/components/ui/`. A page imports them from there and does not restyle them; a feature stylesheet adds layout around them, not a second look. Each primitive has its own small stylesheet that reads only `--pf-*` colour tokens and the scales below, and a test in the same folder (`bun run test`).

**Code layers.** `components/ui` (primitives), `components/shell` (the frames: PlatformShell, Sidebar, Nav, AccountMenu, Bell, FocusFrame, PlatformBackdrop), `components/brand` (the vendored-engine koi and, later, rulers, hatching, registration marks and ASCII art). Pages use `ui`, `shell` and their own feature. Only files listed in `components/brand/allowed-importers.mjs` may import brand art, and `ui` never may (ESLint `no-restricted-imports`; the design-debt `brand-import` rule reads the same list).

**Scales** (`styles/platform/tokens.css`, on `.pf`; a value is chosen from a scale, not invented):

| Scale | Tokens |
| --- | --- |
| Type (px steps, each `calc(Npx * var(--reading-scale, 1))`, so the reading size scales them; zine titles and figures are larger, see Field Zine) | `--pf-text-12` (12px floor), `-14`, `-16` (buttons, tabs, form controls), `-18`, `-22`, `-28`, `-36`, and `--pf-text-body` (15px, participant body text). The older em tokens `--pf-fs-*` are removed; use the nearest step |
| Space (4px base) | `--pf-space-1` to `-8`: 4, 8, 12, 16, 24, 32, 48, 64 |
| Radius | `--pf-radius-0` (square), `--pf-radius-input` (2px, inputs only), `--pf-radius-full` (the switch track only) |
| Border | `--pf-bw-1` (rest), `--pf-bw-2` (emphasis, selection, focus) |
| Shadow | `--pf-shadow-0` none, `--pf-shadow-3` raised action, `--pf-shadow-6` overlay; hard offsets, no blur |
| Layer | `--pf-z-base` 1, `-sticky` 10, `-bar` 20, `-drawer` 40, `-overlay` 60 |
| Control size and motion | `--pf-control` 44px (52px with Larger controls), `--pf-control-lg` 52px, `--pf-dur-fast` 120ms, `--pf-dur` 180ms |
| Warning colour | `--pf-warn` (`#E3B341` dark, `#7A4F00` light, `#664200` on the light workbench, focus and sign-in surfaces): real state only, next to `--pf-err` and `--pf-ok` |

**Focus.** One rule in `styles/platform/base.css`: `.pf :focus-visible` draws a 2px accent outline 3px off the edge (system Highlight in forced colors). A primitive never removes or restyles it. Older feature stylesheets still carry their own focus rules; each goes when its feature moves to the primitives.

**Fonts.** Primitives set `font-family: var(--pf-font-ui, inherit)` and numbers `var(--pf-font-mono, monospace)`; the type roles themselves are defined where the platform loads its fonts.

| Primitive | Contract |
| --- | --- |
| `Button` | Variants `primary`, `secondary` (default), `text` (underlined, no box, link ink), `ghost`, `danger`; sizes `md` (44px) and `lg` (52px). At most one `primary` per action group. `loading` (with an optional `loadingLabel`) sets `aria-busy` and disables the button; `disabled` is the native state. With `href` it renders a link (internal addresses use `next/link`); a disabled or loading link has no address and `aria-disabled`. Square primary buttons have a 4px hard offset shadow; secondary and danger have 2px, text and ghost none. With a mouse, a boxed button lifts 1px on hover and its shadow grows by 1px; hover also underlines the label. Pressing sinks: a boxed button removes the shadow and moves into its offset, a quiet one moves down 1px (80ms press, 120ms release). Reduced or paused motion removes movement. Disabled controls stay opaque with a dashed border (a dashed underline for `text`); loading uses a double border. Contrast modes remove the shadow and the lift. |
| `ToggleButton` | A square glyph button that stays on or off (from `Button.tsx`). `label` is the accessible name in both states, `pressed` sets `aria-pressed`, `pressedIcon` gives the on state its own shape; a rust bar sits under it when on. The caller owns the state. |
| `FindLine` | The one find row: a labelled search input, a secondary Search button, optional extra controls (`children`), an optional "Saved N" link (`saved`, `aria-current="page"` when open) and an optional result count (`count`, a `role="status"` line; pass `""` to keep it mounted while empty). A GET form with `role="search"`; controlled or uncontrolled. |
| `PaperSelect` | The native `<select>` in a square paper box with its own `label` (pixel face) and a cut-paper arrow. Not a custom listbox. Do not put it inside a `Field`. |
| `IconButton` | A `Button` that holds one icon. `label` is required and becomes `aria-label`; the glyph is `aria-hidden`. 44px by 44px. |
| `Field`, `Input`, `Select`, `Textarea` | `Field` owns the label (above), the hint (under the label) and the inline error (below). It wires `for`/`id`, `aria-describedby` (hint, then error) and `aria-invalid` once, so the controls inside do not. Required is said in words. The 2px corner is the only radius besides square. |
| `Checkbox`, `Switch` | Self-labelled rows with the same hint and error wiring; the row is the 44px target. `Switch` is a checkbox with `role="switch"` and applies at once. |
| `InlineError`, `FormErrorSummary` | Errors are field-level by default (`role="alert"` next to the control). The summary is for a long form after a failed submit: it takes focus once and links to each control. |
| `Tabs`, `SegmentedControl` | Off the platform, one text-control style: words, with the open one bold and a 2px rule under it. On the participant platform, sections (`Tabs`) are paper index tabs on a 2px rail, and filters and sort (`SegmentedControl`) are outlined 16px choices that wrap, with a bold selected label and inset lower edge ([Field Zine](ui-theme.md), Tabs). Links (`href` on every item, `aria-current="page"`) or state (`Tabs` is a tablist with roving tabindex and `TabPanel`s; `SegmentedControl` is a radio group). Left and Right (wrapping), Home and End move focus; in state mode they also choose. A phone section row scrolls sideways on one line; the open tab and any focused tab are brought into the strip. Optional `count` on each item, with a space before it in the text ("Saved 3"). |
| `Dialog` | Wraps `PfModal` (native `<dialog>`: inert page, trapped Tab, Escape, focus return to the opener, busy blocking). Sizes `confirm` (440px, no Close button), `form` (560px), `wide` (600px); variants `default` and `danger`. `DialogBody` and `DialogActions` lay out the inside. |
| `Drawer`, `Sheet` | An edge-anchored native dialog (sides right, left, bottom and responsive) for navigation or a long task with context. Slides 180ms with transform and opacity only, off under reduced motion; Escape and the backdrop close it; focus returns to the opener. `Sheet` is a Drawer from the bottom. |
| `Status` | A closed set of keys (`statuses.ts`): draft, logging, ready, submitted, in-review, second-pass, changes-requested, approved, rejected, banned, ordered, placed, packed, shipped, delivered, limited, locked, in-progress, equipped, done, cancelled, and the idea states open, taken, closed, planned, built, declined. Each has one fixed label and one tone (neutral, info, warning, success, danger) from semantic tokens; the word is the signal. Categories and metadata are plain text, never badges. Extend the set only with a real state. |
| `Callout` | Tones `info`, `warning`, `error`, `success`: a rule on the left, the tone said in words (or a title), silent unless `live`. |
| `EmptyState`, `Skeleton` | A paper sheet with one plain sentence, an optional sprite and at most one action; a shaped placeholder with one `role="status"` line. Both in `components/ui`. The old paths re-export them until pages move over. |
| `PageHeader` | The h1 in the zine title treatment (with an optional rust `accent` phrase), one lead line (about 90 characters at most; longer explanations go behind a "How this works" disclosure or in the Docs), an optional stats strip (`MetricStrip` of `Metric`) and the page's one primary action. `PageHead` is a thin wrapper for pages not yet moved. |
| `DataList`, `DataRow`, `MetricStrip`, `Metric` | Description-list rows with dividers (label, value, optional meta and action) and a strip of labelled numbers in the mono face. |
| `ActionBar` | The row that ends a form or card: one primary, the rest secondary or ghost; stacks on phones; `sticky` only in focus-shell forms. Warns in development on a second primary. |

### Shop, Expeditions and Orders (workbench pass, stage 4)

Records: `.ulpi/design/shop-and-money.md`, `.ulpi/design/expeditions-orders-layout.md` for Expeditions, and `.ulpi/design/orders-money-plates.md` for the plates. `records.css` holds the shared list, plate and two-column rules. These screens use the primitives and tokens above and three feature stylesheets (`shop.css`, `expedition-missions.css`, `orders-live.css`); `expeditions.css` now holds only what Events and Referrals still read.

- **Cards.** Shop items use single-link paper cards with inset covers where present; hover and focus underline the title and reveal the direction arrow. Expedition cards are single-link openable plates, one row for each track as wide as the page and compact rows on a phone, with the expedition's sprite on the track's notebook paper and no arrow.
- **Prices and figures.** An Ore price is one component everywhere (card, item page, wishlist): the Ore gem, the figure in the mono face with tabular numbers, and the price before a level discount struck through. Hours, counts and dates are mono. There is no box around a price.
- **Availability is a Status.** The closed set gained `limited`, `locked`, `in-progress`, `equipped` and `done` for the shop flags and the expedition states. Limited and Locked show only where the catalog says so; there is no stock figure and nothing is invented. "Needs Tools LV.5" stays as plain text.
- **Equip is on the page.** An expedition lists the builder's projects in its track, each with its own Equip button; the list scrolls inside itself past five. There is no sheet or confirmation step, and a refusal is written under the button.
- **Orders** on their way are an openable plate each: the first item, the order number, the facts (placed, items, total) and a Status on one line, then the order rail; past orders and saved items are rows in one plate. The rail is a mine track with the ore cart standing at the current stage and the four stages in words under it. A delivered order has an empty cart with the parcel set down at the end of the line; a cancelled one has an empty cart, a barrier and a Cancelled stage; a stage a grant order never had reads as skipped. The words carry every state, and the picture is hidden from screen readers (record [`.ulpi/design/shop-and-money.md`](../../../.ulpi/design/shop-and-money.md), Orders). The order page has the rail on its one torn sheet, with the day under each stage, and the facts in a plate beside it. A ship-to address is not stored, so it is not shown. The wishlist is a tab inside Orders.
- **Checkout.** There is no checkout or confirmation page; Order is a form on the item page, so the focus shell is not used here.

### Discover pages: Explore, Ideas, Community, Review Queue (workbench pass)

- These pages use the primitives above and their own token-only stylesheets (`explore.css`, `ideas.css`, `community.css`, `app/review-queue/queue.css`). Each opens with `PageHeader` (one lead line), then text tabs: Explore and Ideas share the Builders and Ideas row, and Community pages carry the three Community tabs (This Era, Events, Leaderboard) in the paper-tab style described in the theme.
- Explore puts the Builders and Ideas tabs and the find line (search, track, Saved) in one row, then a line that names and counts the list, then one grid of cards. A card is one link target: a flat cover in the track colour, title with a direction arrow, three lines of description, author, the project's stage as a `Status`, entries and time. Hand-cut sheets inset the track cover and highlight the title on hover. Kudos and Save stay separate controls above the card link.
- `/dashboard/ideas` is the live builder idea board (vote, apply, share): Share idea is the button in the page header, the status choices sit on the line over the list, and the ideas are ruled rows of one plate with the votes at the right. One idea has its text on the sheet, with the votes and the way to apply on a plate beside it. Voting buttons are 44px ghost buttons with `aria-pressed`; forms use `Field`, `Input` and `Textarea`, and a refused form shows a live error `Callout`. Idea states (open, taken, closed, planned, built, declined) are `Status` keys.
- Community has three tabs, not text tabs: This Era, Events and Leaderboard. This Era is the Era sheet first (the one torn sheet, with the Era name, the total and a 28-cell meter; no days counter, and no earlier Era, next Era or stage count, because the next Era is a surprise), across the page, with a plate under it for Your part and the sealed line; then the next event (a large date, the RSVP) and Shared goals, with the latest Era Points and News at the side, each on a plate of ruled rows; the goal that repeats the meter is left out of Shared goals; it has no grid of links to other pages and no illustration. The Era meters use `--pf-era-meter` (gold on graphite, rust on paper) and light cell by cell once per page load, off under reduced motion and Pause motion (record `.ulpi/design/community.md`). Community pages carry no sample labels. Community pages carry no chat, threads or comments.
- The signed-in Review Queue groups search and pipeline counts on separate paper sheets.
- The visitor Review Queue keeps its operator-style density but uses `Status` (submitted, second pass), `Callout` for an unavailable or stale queue, `Button` for the Software and Hardware switch, and the platform type roles (no pixel or dot face, no uppercase signage).

## Voice

Plain, technical and direct, written for builders. Short sentences. No decorative dashes. Do not invent dates, prices, eligibility or participant numbers. Keep a control's label the same across the nav, the button and the page it opens. Program facts come from the plans.

## Retired (do not bring back)

- A light-only page with no dark theme.
- The pale stone light canvas (`#F3F0E8`) and its grey-beige panels, replaced by the zine paper on 3 December 2026.
- Barlow Condensed body text. The font files are not shipped.
- The 2026-10-04 muted-grey palette (`#E8E9E6` canvas).
- The warm-charcoal dark theme (`#141210`).
- The yellow dark accent (`#E3C26B` or `#E0BD55` in dark mode). Dark accent is blue.
- The pixel-tile grain and the desaturated icons in dark mode.

### Participant paper surfaces and theme (3 Dec 2026)

Owner decisions of 3 December 2026. On signed-in participant pages, hand-cut paper sheets replace divider-led sections, flat outlined cards and hard title bars, and the page, type, ornaments and page structure follow the sponsor zine. [Field Zine](ui-theme.md) is the one description of that theme; where an older line in this file about the participant platform disagrees, Field Zine wins. Public surfaces and reviewer styling keep their own rules. The paper sheet rules are in its Paper sheets section.

## Where things are

- Product facts: `plans/ROADMAP.md`, the public summary. The working plans are not in this repository.
- Design briefs: `.ulpi/design/`. Only the entrypoint `DESIGN.md` and the design index's "current" rows are current. The rest are records.
- Asset mapping and sources: [`docs/design/asset-catalog.md`](../asset-catalog.md).
