# Brand and type record

Record of the logo, the share image, the cursor, the pixel type, the icon sprites and the Ore currency, as built. The design system ([design system](../../docs/design/system/design-system.md)) and the code are current. A record once built does not authorise a change. Last checked against the code on 15 Dec 2026.

Binds to: [DESIGN.md](DESIGN.md).

## Logo: the miner's helmet mark

**Update, 19 Dec 2026 (owner):** the main mark is now the L of the silver pixel wordmark (`assets/editable/logo/wordmark-flat-bottom.png`), in the top bar, footer, Docs, sign-in and favicon. The helmet below stays as the Apple touch icon only.

### Design read

A hard hat with its lamp lit: the first thing a miner puts on, and the German "Glück auf". It is a hand-drawn pixel sprite from the one-bit icon pack, so it looks drawn, not generated.

### Decision record

Four marks were compared: helmet, loaded cart, cart with pickaxe, crossed tools. The crossed tools turned into a blob when the two sprites overlapped. The owner chose the helmet.

### Scope

- In: the nav, footer and docs logo (`apps/landing/app/_components/home/Logo.tsx`), the favicon, the Apple touch icon, the share image and its alt text, and the lamp blink on hover.
- Out: the wordmark text in the site (it stays real text in Jersey 10) and any new interaction.

### Rules

- 24 by 24 pixels, shown at 24 pixels: one mark pixel is one site pixel. Never scale it by a fraction.
- Plate in the accent, outline in ink, helmet in the paper colour, per theme.
- The lamp is its own path. On hover, with a fine pointer and no reduced-motion request, it blinks once (0.9 s, stepped). Nothing else moves.
- The page head advertises `og:image`, `twitter:image` (large card), the favicon and the touch icon.

## LOADOUT link-share preview

### Composition

- The original 1200 by 630 main background and details stay: grain and grid, corner marks, rulers and depth strip. The "GLÜCK AUF · TECHNICAL BUILDERS" label is centred above the wordmark.
- The helmet emblem is removed from the image. The bottom half of the owner's logo, saved as `wordmark-flat-bottom.png`, is centred and enlarged six times. Its small dirt-coloured details are part of the wordmark.
- The supporting copy sits centred beneath it in Jersey 10: "Build your own technical stack." and "Tools, systems, compute and hardware."
- The depth strip keeps its contrast softened, so the wordmark stays first in the hierarchy.
- No Orry, no new copy, and no depth labels beyond those already on main.
- The Open Graph and Twitter JPEGs are each under 300 KB, with matching alternative text.

`assets/editable/logo/build-share-preview.ps1` regenerates the crops and images from the saved main base, the owner's logo and the local Jersey 10 font.

The base is `assets/editable/logo/share-preview-main-base.jpg`, taken from main on 19 Oct 2026. The earlier imagegen and centred-layout concepts were discarded directions. Do not reapply them.

## Custom cursor: a pixel arrow and hand in LOADOUT's colours

### Design read

A landing page for teenage builders in the locked industrial and signage language, with a pixel-sprite identity. The cursor still looks like a mouse pointer, is pixelated, and fits LOADOUT. A first attempt, a pickaxe, was rejected because it no longer read as a mouse. The classic arrow stays. What makes it LOADOUT's is the ink outline and the theme colours, the same pairing as the buttons and the sprites.

### Choice

Kenney's Cursor Pixel Pack is CC0 under its licence file. It has the classic notched arrow and bold hands in the same style. Used: tile 0168 (arrow) and tile 0157 (index-finger hand). Other packs were rejected: KabGames is silhouettes only, and the Megabyte and Gabl licences were not clear enough.

### Scope

- In: the cursor over the homepage (`.home`), from `apps/landing/app/cursor.css` and the images in `apps/landing/public/loadout/cursors/`.
- Out: the Docs and the 404 page (system cursor), the miner's lamp that follows the pointer (not built, see below), touch screens, and any text, colour or layout change.

### The art

- Both cursors are drawn white with a black outline on a 16 by 16 grid, then recoloured to the ink outline `#0E1215` and the theme's fill, and shown at 2x. Hard edges, no smoothing.
- Fill: blue `#5E9EF4` in the dark theme, matching the icons and buttons; yellow `#FDCF03` in the light theme.
- 32 px for normal screens, 64 px for a pixel ratio of 2.
- Hotspots, the point that clicks, in CSS pixels at 1x: arrow tip `3 1`, hand fingertip `15 3`.
- `assets/editable/cursors/make-cursors.js` makes every image from the two source tiles in `assets/editable/cursors/source/`.

### States

| State | Behaviour |
|---|---|
| Over the page | The arrow. |
| Over a link, button, label or summary | The hand. |
| Light and dark theme | Each has its own colour, and switching the theme changes it at once. |
| Touch screen (`pointer: coarse`) | No custom cursor. |
| Docs and 404 | System cursor. |
| Image fails to load, or the browser lacks the feature | The system arrow and hand (the `auto` and `pointer` fallbacks). |
| Reduced motion | No effect: the cursor does not move or animate by itself. |

Text selection works as usual. Over body text the arrow stays, not the text bar, because the homepage is mostly text.

### Accessibility

- The cursor never carries meaning and is never the only focus indicator. Keyboard focus styles are untouched.
- The ink outline keeps it visible on the dark page and on the light paper. On a button of the same colour, the outline still separates it.
- Browsers limit cursor images to 128 px. 64 px is well inside that.

### Colour-vision modes

Each colour-vision mode has its own cursors in both themes. The fill is the mode's accent in the dark theme and its highlight in the light theme, taken from `apps/landing/app/color-vision.css`:

| Mode | Dark theme fill | Light theme fill |
|---|---|---|
| Standard | blue `#5E9EF4` | yellow `#FDCF03` |
| Protanopia | `#56B4E9` | `#6B4700` |
| Deuteranopia | `#56B4E9` | `#7A4600` |
| Tritanopia | `#E69F00` | `#1A1714` |
| Achromatopsia | `#E9EBE7` | `#4F4739` |

The ink outline stays `#0E1215` in every mode. `make-cursors.js` writes the images as `<name>-<mode>-<theme>.png`, with `@2x` variants, and `apps/landing/app/cursor-palettes.css`, which sets the `--cursor-*` variables that `cursor.css` reads. Regenerate both together whenever a colour-vision token changes.

### Not built: the miner's lamp

An optional soft light around the pointer that reveals the faint depth numerals was in the earlier cursor plan. It needs a small client script, so it is not built. It is worth doing only if the owner asks, at 6 to 8 percent strength, for fine pointers only, and off with reduced motion.

## Pixel font: an open C, and no f ligatures

### Design read

The pixel headings are the site's signage. Signage has to be read at a glance. In Pixelify Sans the letter C reads as an O: the only thing that tells them apart is a one-pixel notch on the C's right side, and in the bold weights the site uses for the hero title, the section headings, the buttons and the card titles, that notch is a hairline slit. "ROCK" reads "ROOK", "BACK" reads "BAOK". The owner noticed it on the 404 page and asked for it fixed everywhere.

The fix keeps the typeface, the sizes, the weights and every layout. It changes two glyphs and the f ligatures. A generic fix would switch the headings to another font, which would change the identity of the whole site, so it is not done.

### Measured cause

Pixelify Sans is a variable font (weight 400 to 700, 1000 units per em). The capital C is one contour. Its right-side opening is the gap between two stubs:

| Weight | Gap between the stubs | Share of the letter's height |
|---|---|---|
| 400 | 80 units (one pixel row) | about 12% |
| 700 | 34 units | about 5% |

At 700 the C is an O with a scratch. The lowercase c collapses the same way (81 units at 400, 35 units at 700).

### Scope

- In: the glyphs `C` and `c` in `apps/landing/public/fonts/PixelifySans.ttf`. The accented forms reuse them and follow.
- In: the standard ligatures for f (fi, fl, ff, ffi, ffl).
- Out: every other glyph, the advance widths and metrics, the font family and file name, any size or weight in the CSS, and the 404 page's Jersey 10 text.

### The change

A standard pixel C (the classic 5 by 7 bitmap letter) keeps one pixel row of stub at the top and at the bottom of the right side, and leaves the rest open.

| Glyph | Master | Old gap (y) | New gap (y) |
|---|---|---|---|
| C | 400 | 270 to 350 | 172 to 448 (three pixel rows) |
| C | 700 | 297 to 331 | 175 to 452 |
| c | 400 | 179 to 260 | 173 to 265 (one pixel row, on the grid) |
| c | 700 | 211 to 246 | 180 to 276 |

For the capital C the stubs shrink from two pixel rows to one, and the opening grows from one row to three. For the lowercase c the stubs and gap are already one row each at 400, so only the bold weight changes. Weights between the two masters interpolate from these points.

The advance width and the outer bounds of both glyphs do not change, so no text reflows.

### Ligatures

The stock font's standard ligatures join f with i, l and f. The joined shapes do not read: "fi" looks like a capital A. Browsers apply standard ligatures by default, and the platform used to hide them with a `liga 0` rule on `.pf` and five per-component rules. The joined glyph still showed outside `.pf`, on the homepage, Docs and the 404 page, and in places the rule did not reach. At reading size 200 the Expeditions card "Profile before you optimise" read "ProAle before you optimise".

The font patch script (`assets/editable/fonts/patch-pixelify-c.py`) empties the five ligature rules, so the font never joins f with i, l or f. The ligature glyphs stay in the file, unused. The per-component workarounds are removed, because they have nothing left to do. Advance widths, glyph shapes, fractions (`frac`) and the discretionary `dlig` (off by default) are unchanged.

### States

| State | Behaviour |
|---|---|
| Weights 400 to 700 | The opening stays open at every weight, including the 500 and 600 used by the Docs. |
| Sizes | Checked from the 12 px tag to the 122 px hero title. |
| Themes | Colour is untouched. |
| Fallback | A browser that cannot load the font shows the system font, as before. |

### Source and licence

Pixelify Sans is licensed under the SIL Open Font License 1.1 and has no reserved font name, so a modified copy may be used and shared under the same licence. The unmodified font and the patch script live in `assets/editable/fonts/`. The licence text stays next to the font in `apps/landing/public/fonts/`.

### Accessibility

- A C and an O no longer depend on a one-pixel feature, which helps readers with low vision, dyslexia and small screens. No colour or contrast changes.
- Text stays real text, so selection, search, translation and screen readers are unaffected.

## Final pixel icons

**Design read:** keep LOADOUT's industrial field-manual identity, and use the owner's final icon artwork for the homepage glyphs.

### Source and export

- The full owner-supplied PNG set is archived in `docs/design/references/2026-10-06/final-pixel-icons/source/`.
- Active app sprites are transparent 32 by 32 PNGs in `apps/landing/public/loadout/sprites/`.
- Each exported sprite is cropped to its non-transparent artwork, then fitted proportionally inside a 28 by 28 area on the 32 by 32 canvas, with nearest-neighbour sampling. That keeps the source pixel art and leaves a transparent 2 px margin.
- `LoadoutIcon` uses the sprites for every active icon glyph, including the currency icon, the FAQ chevron and the Requisition milestones. The complete source-to-runtime mapping is in the [asset catalog](../../docs/design/asset-catalog.md).
- The LOADOUT brand mark, wordmark, lockup, favicon, and scene and cloud SVGs stay separate.

### Homepage treatment

- Keep the existing call sites, labels, spacing, layout, colours, motion and destinations.
- Sprites are decorative, with empty alt text and `aria-hidden`.
- Render through the existing pixelated image styling, and keep the current sizing rules.

### Scope

- No new UI flow, product copy, palette, typography or page layout.
- Every active icon asset is exactly 32 by 32 RGBA, with transparent pixels around the artwork.
- Original source PNGs stay in the repository for review.

## Ore: the global currency's name and icon

### Decision record

The owner renamed the global spendable currency from Bolts to **Ore** on 13 Oct 2026, and chose the gem as its icon. Taler (coins) was the other candidate and was dropped. The site is a mine (depth markers, the helmet and the lamp), you dig ore and then spend it, and English-speaking teens read it at once. The programme was pre-launch, so the rename cost words only.

### Design read

The currency is the one thing a builder collects, so its name and mark carry the identity of the programme. A bolt belonged to the old "slot and bolt" logo. A gem of ore belongs to the mine. A generic game currency (coins, gems, credits) could belong to any shop. Ore, drawn as the pack's pixel gem, belongs to this one.

### Wording rules

- The name is **Ore**, capitalised when it means the currency. The mineral stays lowercase. It is a mass noun, like Gold: "earn 25 Ore", "Ore is global", "enough Ore", "the Ore multiplier". There is no plural "Ores".
- Verbs agree with a singular subject: "Ore is spendable currency", "Ore does not split into track wallets".
- Titles and labels keep their shape: "Ore, XP & levels", "Ore to spend", "Ore bonus", "ORE" in upper-case labels.
- The FAQ question is "What is Ore, and what is Track XP?".
- The accent colour is "Ore Yellow".

### The icon

- `apps/landing/public/loadout/sprites/ore.png` is the gem from the one-bit icon pack. It is 16 by 16, with each pixel doubled to 32 by 32, in the same two colours as the other sprites (outline `#0E1215`, fill `#FDCF03`). The theme filter recolours it like the rest. The `ore-nudge` animation replaced the old bolt nudge and is otherwise unchanged.
- The owner's `bolt.svg` artwork is kept on disk as an unused source file. It is not shown anywhere.
- The `ϟ` glyph in the hero facts is a lightning mark, not the currency, and stays.

### States

| State | Behaviour |
|---|---|
| Rewards card "Ore" | The gem sits where the bolt did, titled Ore, labelled CURRENCY. |
| How it works outcome "Ore to spend" | The gem nudges up and tilts 2 degrees on a 2.4 s ease-in-out loop. |
| Dark and light | The two-colour sprite is recoloured by the existing filter in both themes. |
| Reduced motion | The nudge stops. |
| Docs | The page that explains Ore, XP and levels is titled "Ore, XP & levels". Its address, `/docs/progress`, does not change. |

### Accessibility

- The icon is decorative (`aria-hidden`), as the bolt was. The name Ore is real text beside it.
- No colour, contrast or size change. The gem is 32 pixels square, like the other card icons.

### Records that still say Bolts

Briefs and audits written before 13 Oct 2026 still say Bolts, because they describe what was true when they were written. Do not rewrite them to match.
