# LOADOUT asset catalog

This index records where LOADOUT-owned art lives, whether the website uses it, and where it came from. Keep every final asset in one location. `references/` submodules are not LOADOUT artwork and remain pinned and untouched.

## Website assets

### Fonts

The homepage uses Jersey 10 for the wordmark, Pixelify Sans for headings and buttons, IBM Plex Mono for body and utility text, and DotGothic16 for small labels. JetBrains Mono (ASCII art) loads through `next/font/google`. The self-hosted files under `apps/landing/public/fonts/` are Jersey 10, Pixelify Sans, IBM Plex Mono and DotGothic16 (`dotgothic16/`: the Latin, ←, → and ★ files Google Fonts serves, unchanged), with their OFL notices. The current font roles are in [the design system](../design/system/design-system.md).


Official SIL Open Font License notices are included beside the self-hosted files: `Jersey10-OFL.txt`, `PixelifySans-OFL.txt`, `IBMPlexMono-OFL.txt` and `dotgothic16/OFL.txt`. JetBrains Mono is fetched by the framework under its own licence from [Google Fonts](https://github.com/google/fonts).

The optional Phantom Sans setting uses the Regular, Bold and Italic WOFF2 files in `apps/landing/public/fonts/phantom-sans/`. They were copied from Pixl's live site at `https://pixl.hackclub.com/fonts/phantom-sans/` and are loaded locally only when a visitor enables the setting. This provenance does not establish a license for the WOFF2 files: the MIT license recorded for the pinned Pixl repository does not, by itself, document coverage of these live font assets, and this repository records no separate font permission. Do not present the pinned repository license as covering these files.

### Pixel font

`apps/landing/public/fonts/PixelifySans.ttf` is Pixelify Sans with a widened opening in the capital C and the lowercase c, and without its f ligatures (fi, fl, ff, ffi, ffl). The stock font (`PixelifySans.original.ttf`) and the script that patches it (`patch-pixelify-c.py`) are in `assets/editable/fonts/`; the licence (SIL Open Font License 1.1, no reserved font name) stays in `apps/landing/public/fonts/PixelifySans-OFL.txt`. See `assets/editable/fonts/README.md`.

### Cursor

`apps/landing/public/loadout/cursors/` holds the homepage cursors: `arrow-*`, `hand-*`, `grab-*`, `grabbing-*`, `pet-*`, `petHeart-*`, `pinch-*`, `shake-*`, `thumbs-*` and `stop-*` PNGs, each in `dark` (blue fill) and `light` (yellow fill), at 32 px and as `@2x` versions at 64 px for screens with a pixel ratio of 2. Hotspots in CSS pixels: arrow 3, 1; hand 15, 3; open hand 17, 17; fist 17, 19; petting hand 17, 17; petting hand with a heart 17, 25 (40 px); pinch 17, 17; shaking fist 17, 13; thumbs up 19, 15; stop hand 15, 15. They are Kenney's Cursor Pixel Pack tiles 0168 (arrow), 0157 (hand), 0138 (open hand), 0139 (fist), 0175 (flat petting hand, also used for the heart version, which adds a small pink heart drawn in the generator) and 0178 (pinch), CC0, plus three of our own for the mole (a shaking fist drawn by hand on the 16 by 16 grid, and a thumbs up and a stop hand from an image-model sheet shrunk onto the grid and tidied), recoloured to LOADOUT's ink outline and theme fill by `assets/editable/cursors/make-cursors.js`, which reproduces the PNGs exactly from the sources in `assets/editable/cursors/source/`. `app/cursor.css` applies them; the open hand and fist show on the mole (see [`.ulpi/design/mole-record.md`](../../.ulpi/design/mole-record.md)). The four candidate packs were removed on 2026-10-20; their licence record and Gabl's editable source are in `assets/archive/cursor-packs/`.

### The mole

`apps/landing/public/loadout/mole/` holds the homepage mascot as two sprite atlases: `mole.png` (640 by 1280, about 115 KB: 184 frames of 64 px in a grid of 10 by 20, twelve sheets in the order moving, expressions, dig and peek, picked up, petted, reactions, walk and run cycles, idle and jump, a second walk of 8 frames, looking around with moods, falling, landing, jumping for joy and being pinched, and being dazed and getting back up) and `fx.png` (256 by 96: 19 effects of 32 px, such as hearts, sweat, the anger mark, Zs, stars, dust and dirt). The art was generated with an image model (GPT) from the prompts in `assets/editable/mole/PROMPTS.md` and then cleaned: the magenta background keyed out, each sprite found as its own shape, shrunk to size with a box filter, anchored to the ground line and locked to one 22-colour palette. The original source sheets are not tracked; `assets/editable/mole/slice-sheets.cjs` is included but needs those files to regenerate frames. The checked-in cleaned 64 px frames are sufficient to rebuild the atlases. From the repository root, replace `<output-folder>` with a disposable directory and run `node assets/editable/mole/build-atlas.cjs assets/editable/mole/frames <output-folder>`, then `node assets/editable/mole/cut-frames.cjs <output-folder>/mole.png`. The second command blanks unused frames only in that output atlas. On 7 Dec 2026 the 64 px frames were put on a clean pixel grid with `assets/editable/mole/clean-frames.py` (stray single pixels merged, the dark outline made one colour and one pixel wide, claws and hands kept exactly as drawn), so every pixel is whole, opaque or transparent, and the atlas scales by whole numbers without blur. The rebuilt atlases match the shipped files byte for byte. `apps/landing/app/_components/mole/frames.ts` names every animation.

### Prize photos

`apps/landing/public/loadout/prizes/` holds eight product photos: `framework-16`, `esp32`, `rpi`, `soldering-iron`, `samsung-t7-ssd`, `a1-mini`, `domain-grant` and `centauri-carbon`, all `.webp`, about 310 KB together. They come from Pixl's shop and are used under the Pixl owner's permission and MIT licence; each source path is in `docs/source-audit/ATTRIBUTION.md`. They show products made by other companies as examples, not as promises. The homepage belt (`PlannedPrizes.tsx`) shows six of them. `samsung-t7-ssd` and `centauri-carbon` are not on the belt; the prize-photo e2e spec (`apps/landing/e2e/prize-photos.spec.ts`) lists all eight.

### Shop photos

`apps/landing/public/loadout/shop/` holds the 64 cut-out product pictures for the proposed shop catalog (`apps/landing/lib/platform/shop.ts`), all `.webp`, 2.25 MiB (2,357,266 bytes) together. File names carry an eight-character content hash (`name.<hash>.webp`) so a changed picture is never served from a stale cache. The pictures come from Pixl, Stardance and Wikimedia Commons; each source, author and licence is in `docs/source-audit/ATTRIBUTION.md`, and Commons photos show their credit on the item page. Items without a suitable photo use the owner sprites in `public/loadout/sprites/`.

### Order rail

The order progress rail is built from pixel sprites in `apps/landing/public/loadout/sprites/`, drawn in the five house colours and checked like the others: `ore-cart` and `ore-cart-loaded` (a side view of an ore cart, empty and carrying a taped parcel), `parcel`, `barrier` (a closed line), all 16×16 art at twice its size, and the track pieces `rail-laid` (a gold rail on a sleeper), `rail-ahead` (the same in dark steel, for the part not yet travelled), `rail-ahead-dim` (the part not yet travelled in the darker yellow, for a dark page ground where steel has no contrast; the new-project room uses it in the dark theme) and `rail-end` (the buffer). The new-project room's step rail (`WizardRail.tsx`) is made of the same pieces. `assets/editable/icons/build-rail-sprites.py` holds the drawings and makes the PNGs. `app/_components/platform/PixelSprite.tsx` shows a sprite unsmoothed anywhere on the platform. The cart is not the front view with a heap of ore in `equipment-box.png`, which pictures the parts grant.

### Logo and share image

The main mark, the L of the silver wordmark, is drawn in `apps/landing/app/_components/home/Logo.tsx` and is also the favicon `apps/landing/app/icon.svg`. `apple-icon.png` is the touch icon and still shows the helmet. `opengraph-image.jpg` in `apps/landing/app` is the 1200 by 630 share image (under 300 KB), with its `.alt.txt`; Next.js reuses it for the Twitter card, so there is no separate `twitter-image.jpg`. They preserve main's original background and details; its blue label is centered above the wordmark, the helmet is removed, and the enlarged bottom logo variant—with dirt-colored details—sits above centered Jersey 10 tagline and track names. The depth-strip readout is softened. `assets/editable/logo/build-share-preview.ps1` reproduces the exports from `share-preview-main-base.jpg`. The owner's 2304 by 768 presentation of both variants is `assets/editable/logo/wordmark-composite-2304.png`; the 192 by 64 PNGs remain the pixel masters. Exact source revisions and unused logo alternatives are recorded in that folder's README.

### Current icon sprites

The 32×32 transparent PNGs in `apps/landing/public/loadout/sprites/` are the current homepage glyphs. `LoadoutIcon` maps these filenames to UI names.
Pixel-art rule: every pixel is fully opaque or fully transparent, and the art uses a few flat colours (the house palette: ink `#0e1215`, plate `#222a30`, yellow `#fdcf03`, darker yellow `#c99205`, light yellow `#fff08a`). Nothing is smoothed or scaled by a fraction. `.github/scripts/check-sprites.cjs` enforces this for the sprites, cursors, mole atlas and icons on every pull request (Repository integrity).
The finer sprites made from the large source renders (`cap`, `check`, `cloud`, `code`, `document`, `list`, `ticket`, `xp-star`, `cardputer`, `probe`) are built by `assets/editable/icons/build-source-sprites.py` from `docs/design/references/2026-10-06/final-pixel-icons/source/`. They keep 32 px detail instead of doubled 16 px pixels. On 20 Dec 2026 `assets/editable/icons/clean-sprites.py` tidied them without redrawing: a highlight or shade pixel with no neighbour of its own colour takes the colour around it, and ink is never touched. `people` (three workers) needs more than 32 px, so it is a 64×64 sprite (the shop shows it at 64 or 128 px); a sprite that needs more than 32 px should be 64×64 and shown at a whole multiple of its size. 13 sprites nothing used (`arrow-right`, `cross`, `domain`, `down`, `faq-chevron`, `flask`, `gift`, `globe`, `hoodie`, `layers` and the three `requisition-` medals) were removed on 20 Dec 2026 and can be recovered from git history.
The four `track-tools`, `track-systems`, `track-compute` and `track-hardware` PNGs there are the owner's own drawings from the sponsor zine (16×16 art at twice its size). The participant platform uses them for track icons and for the picture of a project without one.
`ledger-earned`, `ledger-spent` and `ledger-pending` (a pickaxe, a torn receipt and an hourglass, 16×16 art at twice its size) mark the rows of the participant Ledger. `assets/editable/icons/build-ledger-sprites.py` holds the drawings and makes the PNGs.

| Source PNG | Runtime sprite |
| --- | --- |
| `RPG_Gem_Jewelcrafting_Diamond_Points_Currency.png` (one-bit icon pack, 16 by 16, each pixel doubled) | `ore.png` |
| `code-source.png` | `code.png` |
| `builder-source.png` | `builder.png` |
| `list-source.png` | `list.png` |
| `document-source.png` | `document.png` |
| `wrench-source.png` | `wrench.png` |
| `gear-source.png` | `gear.png` |
| `cpu-source.png` | `cpu.png` |
| `board-source.png` | `board.png` |
| `xp-star-source.png` | `xp-star.png` |
| `laptop-source.png` | `laptop.png` |
| `cloud-source.png` | `cloud.png` |
| `equipment-box-source.png` | `equipment-box.png` |
| `worker-team-source.png` | `people.png` |
| `graduation-cap-source.png` | `cap.png` |
| `terminal-source.png` | `terminal.png` |
| `ticket-source.png` | `ticket.png` |
| `storage-drive-source.png` | `storage.png` |
| `checkmark-source.png` | `check.png` |

Original source artwork remains in `docs/design/references/2026-10-06/final-pixel-icons/source/`; every original was renamed descriptively without changing image pixels or transparency.

### Bolt source

| Runtime file | Purpose |
| --- | --- |
| `apps/landing/public/loadout/bolt.svg` | Owner-supplied custom Bolt SVG; kept byte-for-byte at its original URL. |

The homepage uses `apps/landing/public/loadout/sprites/ore.png`, the ore gem, as the currency icon. The owner's `bolt.svg` is not shown anywhere and is kept as it was. Original brand artwork and favicon files are retained. Navigation now displays the reference's simple CSS hexagon; the footer brand and favicon keep their existing artwork.

The abandoned hero workshop background (31 PNGs, six scenery SVGs, `HeroWorkshopBackground.tsx` and `hero-workshop-background.css`) was removed on 2026-10-20. `bolt.svg` remains unchanged.

### Agent app logos

| Runtime file | Purpose |
| --- | --- |
| `apps/landing/public/vendor/agent-logos/*.svg` | Claude, OpenAI and Antigravity marks on the staff MCP copy button; source and licence in the folder's `README.md`. |

## Editable and incoming source artwork

- `assets/archive/icons/` holds the retained 32 px Bolt and track-layer references. The Rivet avatar and mascot concepts moved to the Orry project on 2026-10-20; they are not homepage assets.
- `assets/editable/icons/loadout-icon-palette.ase` is the icon palette source.
- `assets/editable/homepage/rail-components-source.ase` is the editable rail source.
- `assets/archive/homepage-variants/` holds distinct older and alternate structures/workbench images. The three byte-identical old copies removed earlier are not included.

New art is prepared outside the repository until it is approved. After approval, move it to its final runtime or source location and update this catalog. Never keep two identical runtime exports in separate folders.

## Asset naming and provenance

Use lowercase kebab-case names that describe subject and role. Keep numbered sequences only where order matters. Record the original filename and content hash in the commit that adds the asset, so an export can be traced to its source. Source license and third-party reuse rules remain owned by `docs/source-audit/` and `references/README.md`.

## Font files and checksums

The four self-hosted font files in `apps/landing/public/fonts/` are official Google Fonts files. Jersey 10, Pixelify Sans and IBM Plex Mono are under the SIL Open Font License 1.1. Each family's OFL notice sits beside its files. The record of 4 October 2026 gave the SHA-256 values below and said all four matched Google Fonts revision `9710da1eacb3be272583c3224dcb70f9da6eadbb`. The files were checked again on 15 December 2026.

| File | SHA-256 | Check on 15 Dec 2026 |
| --- | --- | --- |
| `IBMPlexMono-Regular.ttf` | `6a3412f058c7d8dfd9170c41e85ade48e5156ecb89356110ca57a0a27734af46` | Matches |
| `IBMPlexMono-SemiBold.ttf` | `d3c38e55c78f5b0f28009fddba4834ec503278936a5986032424c9bd2d23aa46` | Matches |
| `Jersey10-Regular.ttf` | `db9cbd091617048a145d249daa2b815fe7083be6ab66ac26626e21a4e01c3e82` | Matches |
| `PixelifySans.ttf` | Recorded: `9ba86cd010a4de309d263ceff8e8044092c9db7efda869620cb9ff1c4389e8a5` | Does not match. The file on disk hashes to `830af6039ea72ceebd6f502120ea2ebfe56607dfeccd3424571a636f70f71621`. [owner: confirm the upstream revision and which file is correct] |

Until that is confirmed, the all-four-match statement above is not verified.

## Mole art kit

The mole is the interactive homepage mascot, also called Orry. It is original LOADOUT art, not a reference asset. Only the built atlas ships in the app. The kit that builds it is in the repository.

| Fact | Value |
| --- | --- |
| Runtime | `apps/landing/app/_components/mole/` |
| Built atlas | `apps/landing/public/loadout/mole/mole.png` and `fx.png` |
| Animation contract | `apps/landing/app/_components/mole/frames.ts` (frame names are runtime identifiers) |
| Editable source | `assets/editable/mole/`: build kit, prompts, slice and atlas scripts |
| Frames | `assets/editable/mole/frames/` (64 px) |
| Raw sheets | Not in the repository (about 11.5 MB). The owner decides where they are kept. |
| Design brief | [`.ulpi/design/mole-record.md`](../../.ulpi/design/mole-record.md) |

Before you replace the atlas, run `node build-atlas.cjs frames <out>`, then `node cut-frames.cjs <out>/mole.png`, and compare the output with the live `mole.png`. The rebuild matched byte for byte when it was checked on 7 December 2026. The slicer needs the raw sheets, so slicing from the sheets is not possible from the repository alone.
