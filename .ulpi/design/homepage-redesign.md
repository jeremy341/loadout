# Homepage redesign: shorter page, zine look (Dec 2026)

**Status:** design brief for `feature/homepage-redesign`, written 19 Dec 2026 before code. Owner request (Jerry, 19 Dec 2026): act on Johnny's feedback that the homepage feels "super vibecoded" and has "way too much info". The owner chose the full plan: new hero with a Throttle-style line ("Build your own loadout"), the dashboard's paper look, Toolbelt and other later systems off the homepage, How it works kept, and a much shorter page. When this ships, [homepage.md](homepage.md) is rewritten to match and this brief is folded into it.

**Owner change, 20 Dec 2026:** the depth markers are back between the sections.

**Supersedes on the homepage:** the 12 Dec 2026 rule in homepage.md that "the homepage effects stay". The owner's 19 Dec choice of the full plan removes the scrambles, magnetic corners, depth markers and glow, margin ASCII, reveals, film grain, and the marker-pass entrance from `/`. The owner brought the depth darkness back on 20 Dec 2026: one fixed layer behind the content whose opacity follows the scroll position (depth-dark.css), nothing at the top and the full shade at the bottom.

**Owner changes, 19 Dec 2026 after the first preview:** the film grain, the footer's drawing-sheet title block, wordmark and "Geprüft" stamp, and the How it works flow chart (steps 1 to 6, the three outcomes and the 49 h worked example) come back. Section 4 then keeps only the level bar and the Coming later line. Later the same evening the owner cut the hero's left side to the headline "Build your own loadout.", its blue line "Ship projects, earn the gear." and the two buttons: the eyebrow, the support line and the "Not open yet" note left the hero. The L of the silver pixel wordmark became the main mark in the top bar, footer and favicon. The draft status stays in the FAQ and the footer. The components stay in the repo where other pages use them (404, error, Docs, accessibility page).

**Owner request, 19 Dec 2026 (late), levels, prizes and hero touches:**

- **Levels** (redone 20 Dec 2026 after the owner rejected the chart, the rail and the ticket version): one paper card per milestone (LV.5, 8, 11, 15, 18, 20) with its hours, twenty blocks where one lit block is 1% off, the discount figure and an "Earn a ticket" stub (21 Dec 2026: was "+10% ticket", which read as each level adding 10%). Below them one sheet shows "Up to 30% off" as a bar of 20 blue level blocks and 10 gold ticket blocks, with one note: a ticket is a Field Requisition, 400 Ore or more, ordering not open. The lead says the numbers are a draft. No staircase and no sideways scrolling: three cards across on phones and tablets, six from 1000px. Every figure comes from `lib/platform/progress.ts`, `requisitions.ts` and `shop.ts`.
- **Prizes** are six paper cards on the page instead of one sheet with six columns: each is a little crooked, the sticker photo breaks out of its corner, and the price is a solid Ore tag with "about N h" under it. Names, prices and hours still come from the shop catalog, unchanged.
- **Hero touches**, all stopped by the motion preference (system reduced motion or the Reduce motion setting on the site): the headline letters resolve out of terminal glyphs once on load, ripple under the pointer and replay when a hero button takes focus, and always settle; the six prizes ride a spiral path around a tilted ball that turns on its own, can be dragged or turned with the arrow keys, slows on hover and shows the front item's name and price; the ASCII drawings brighten while the pointer is on the headline; and a one-line terminal under the buttons types the worked example (49 h to 490 Ore to Raspberry Pi 5, from the shop catalog). The headline keeps its real text as its label, the lettered copy is aria-hidden, every letter keeps its real glyph in the layout so nothing moves, and the two-line wrap at 1440px is unchanged. With motion off the final text shows at once. The terminal line is the one new piece of copy in the hero; the owner can cut it without touching the rest.

**Owner request, 21 Dec 2026, levels copy:** each milestone card's stub reads "Earn a ticket", because "+10% ticket" on all six read as each level adding another 10%. The Levels lead and the How it works "Level up" step say a higher level makes prizes in that track cheaper, since the discount comes only from the item's track while Ore spends anywhere. The Tracks note says a project's approved hours level up its track, instead of naming Track XP, which nothing else on the homepage explains. Copy only: no layout, motion or asset change.

**Owner request, 21 Dec 2026, phone hero (700px and narrower):** the two hero buttons share one row (13px capitals, 56px tall) instead of stacking at full width, and stack again when the row is too narrow for both, as at 320px or large reading sizes. That lifts the ball of prizes about 70px, so it and its caption reach the first screen on most phones. The ball is 300px tall instead of 320px and its stickers are 28% of it instead of 32%, so they overlap less. Wider screens are unchanged.

## Audience and job

A 13 to 18 year old who has never heard of LOADOUT, usually arriving from a Slack post on a phone. In ten seconds they should be able to say what LOADOUT is (build technical projects in one of four tracks), what they get (Ore for gear, cheaper gear the more they build in a track) and what to do (RSVP or read the Docs).

## Page order

| # | Anchor | Section | Words (target) |
| --- | --- | --- | --- |
| 1 | `#top` | Hero: eyebrow, h1 "Build your own loadout.", accent line "Ship projects, earn the gear.", the fixed support line, RSVP and Read the docs, one status line. Prize photos as a fanned sticker stack on the right (one column on phones). | 45 |
| 2 | `#tracks` | Pick your track: four paper tiles (sprite, name, what the work is and the kinds of thing it takes, as tags), then two lines under them: apps, games and websites count when you built the hard part, and one track per project. | 50 |
| 3 | `#process` | How it works: the owner's flow chart, cut on 20 Dec 2026 to three steps (Pick, Ship, Spend), two outcomes (Ore, Track XP), the 49 h → 490 Ore example and a dashed line back to the start. Journalling, review rules and the profile stay in the Docs. | 100 |
| 4 | `#loop` | Your track levels up: six milestone cards and the "Up to 30% off" bar, with a link to the Pricing doc. | 70 |
| 5 | `#shop` | Prizes: the existing belt, each card also showing the approximate hours (Ore ÷ 10). | 25 |
| 6 | `#faq` | Six questions: Who can join, Is it open yet, What counts as a project, Can I use AI, Is this a real Hack Club program, Where do I ask something else. A link to the Docs FAQ for the rest. | 120 answers |
| - | footer | A two-sentence note from Jerry signed with the organisers, the draft status once, link columns pointing at the Docs. The drawing-sheet title block, the wordmark and the "Geprüft" stamp stay. | 60 |

Removed from the homepage, still in the Docs: Toolbelt (`/docs/toolbelt`), Levels and Requisitions (`/docs/pricing`, `/docs/requisitions`), Community Eras (`/docs/eras`), Research Mode (`/docs/research`), "Where LOADOUT comes from" (`/docs/team`), and seven FAQ answers (`/docs/faq` already answers them).

## Copy that stays fixed

The owner decisions in homepage.md still hold wherever their copy now lives:

- Support line, verbatim: "Build tools, servers, GPU projects or hardware. Earn Ore for approved work and spend it on your next build."
- LOADOUT is a proposal; Hack Club has not accepted it. Said once, in the footer, and in the FAQ answer.
- No start date has been confirmed (FAQ answer, unchanged).
- Levels: up to 20% off at LV.20, about 275 approved hours in one track. Levels never reset.
- Prices are working prices, provisional until the shop opens. Said once, under the prizes.
- Research bonus is planned, never promised as bonus Track XP. The homepage only links to the Research doc.
- `copy-truth.test.ts` keeps its checks; those whose copy left the homepage now read the Docs page that holds it.

## Visual direction

- **Paper, not lines.** Each section's content sits on one wavy-edged sheet, the dashboard's paper (the stock and edge recipe already copied into `home.css` for Levels and Toolbelt, now one shared `.zsheet`). Inner boxes are the sunk paper. No card grids with mono labels.
- **Two faces.** Pixelify Sans for headings and buttons, IBM Plex Mono for reading, Jersey 10 only for big figures. No DotGothic16 or JetBrains Mono in the new sections.
- **Blunt figures.** 49 h, 490 Ore, LV.20 and 20% are set big in Jersey 10 with a short label.
- **Track colours** from the platform (`--tk-*` values), only as a stripe and a fill, with the track name always written.
- **Sticker photos.** The prize photos get the zine's cut-out edge.
- **Moving things:** Orry the mole and the hero touches above (headline scramble, sticker drift, terminal line). Hover and press states on buttons and the prize cards stay. The Glück auf shift stamp and the console greeting stay as hidden extras; nothing else animates.
- Both themes from the existing `#theme` switch; no new colours beyond the platform's paper and track values.

## States, responsive, accessibility

- Widths checked: 1440, 834, 390, 320, both themes, no sideways scroll.
- Hero: two columns from 900px, one column below with the sticker stack under the buttons and smaller.
- Track tiles: four columns from 1024px, two from 640px, one below.
- Headings: one h1, an h2 per section, h3 inside sheets. The figures row is a list with plain-text labels; arrows are `aria-hidden`.
- The level blocks are decoration; every figure they show is written beside them in text.
- Forced colours and strong contrast: sheets fall back to a 1px current-colour border, as the existing sheet does.
- Everything is visible with JavaScript off: no reveal classes, no hidden-until-scrolled content.
- Reading size 150 and 200: tiles and figures stack.

## Acceptance

- The homepage has six sections and the footer, and about 550 words outside the FAQ answers since the flow chart came back.
- No magnetic corner, reveal or marker pass runs on `/`. The depth markers came back on 20 Dec 2026 (−000 M to −400 M, one before each section, with the pointer glow). The film grain, the ASCII drawings, the hero touches and the scroll-driven depth darkness do; all of them except the darkness (a shade that follows the scroll, with nothing moving) stop with the motion preference.
- axe finds no serious or critical issue on desktop or mobile.
- Unit tests, lint, typecheck, deadcode and the build pass; the homepage e2e tests describe the new page.

## Skills

The UI guide names seven skills. They were not available in the environment that wrote this brief, so none is claimed as used; the brief follows the design system and the Field Zine theme directly.
