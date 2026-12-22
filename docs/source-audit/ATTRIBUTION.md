# Attribution and reuse record

## Reference handling

`references/` contains four pinned top-level Git submodules. A limited Pixl landing subset was copied for Stage A local comparison and then redesigned in Stage B. The final homepage retains adapted Next.js, Lenis, navigation, and reveal patterns; copied Pixl media and source-specific pages were removed. No YSWS Template, Stardance, or Stasis files are copied; the platform preview pages read a few of their files for method only (see "Platform preview pages — 2026-10-20" below). The owner states (2026-10-20) that reuse of all four references is permitted; see "Reuse permission statement — 2026-10-20" below. The written grants are not yet in the repository. Use `git submodule update --init` to populate the references in a fresh checkout. Do not recurse into Stardance's nested `secrets` submodule: its GitHub remote returned “Repository not found” on 2026-10-05.

## Pixl

Hack Club Pixl is the PRIMARY ENGINEERING BASE. Its pin is the latest upstream `main` commit `ac9f0b46ac594be3a7fd712851408311662ce544` (13 Dec 2026). The committed gitlink records this commit; the existing copies were taken from `8141b992e92e05583246fd914c63a101100f6fe4`. Its upstream root license is MIT, "Copyright (c) 2026 Pixl"; the full original notice remains in `references/pixl/LICENSE` and is reproduced below. MIT does not cover everything in the Pixl repository; see "Pixl licence exceptions — 2026-10-20" below. The top-level LOADOUT `LICENSE` retains both the Jerry and Pixl copyright notices. Final reuse decisions are recorded in this file. Owned SVGs and licensed fonts are recorded in the [asset catalog](../design/asset-catalog.md). Pixl and Hack Club do not endorse LOADOUT by virtue of this reuse.

## YSWS Template

EDRipper/ysws-template at `1ac191fa5eee1e57983b29ab7101f700c166e207` on `master` is the GENERAL YSWS OPERATIONS / INFRASTRUCTURE REFERENCE. The checkout has no root license or README, no reported repository license, and backend package metadata says `UNLICENSED`. Its Git submodule is a link to the upstream repository; no source files or assets are copied into LOADOUT. As of 2026-10-20 the owner states that reuse is permitted (see "Reuse permission statement — 2026-10-20"; written evidence pending). Log every copied file in the Pixl port map (removed from the repository; see git history) and keep any notice the file carries.

## Stardance

Hack Club Stardance at `5b6bfb86462e0edc68592d6985168d09543f00d5` on `main` is the PEER REVIEW / QUALITY SCORING / MULTIPLIER / VIRALITY / COMMUNITY POLL REFERENCE. The newest pin also contains a poll popup, which LOADOUT has not selected. The checkout has no LICENSE file and no reported repository license. Its Git submodule is a link to the upstream repository; no source files or assets are copied into LOADOUT. LOADOUT retains its own four rating areas, Ore currency, and product rules; any adopted mechanics are reimplemented independently unless the owner decides to copy code under the 2026-10-20 permission statement below, in which case the files are logged in the Pixl port map (removed from the repository; see git history).

## Stasis

Hack Club Stasis at `7a230ced9ad793f0ad4cda30a7d71c02a58da6b6` on `main` is a hardware hackathon reference. The pinned checkout has no root LICENSE file, and GitHub reports no repository license for it (checked 2026-10-11, when the pin matched upstream `main`). Reuse permission was reported by the project owner on 2026-10-11: an informal written reply from Hack Club, quoted as "Yea sure youre free to use it no worrys". The sender, date and channel still need to be recorded here. LOADOUT's reuse is limited to the components listed in `DECISIONS.md`. Stasis copy, artwork, photos, logos, event dates, location, scale and operating claims are not copied. Credit Stasis wherever its code is adapted. The owner's 2026-10-20 statement (below) widens the stated permission to all four references; the Stasis rows in `DECISIONS.md` that say "not adopted" stay as they are until the owner decides otherwise.

## Future additions

Before copying code, text, or assets from any reference, preserve required notices, record the exact source SHA and paths (in the Pixl port map for the platform port, removed from the repository; see git history), and update the source bases section of `reference-audits.md` and `DECISIONS.md`. For a reference without an identified licence, the basis is the owner-stated permission recorded below, with evidence pending; replace that statement with the written grants when they are attached.

## Phantom Sans WOFF2 provenance — 2026-10-18

The accessibility follow-up includes `Regular.woff2`, `Bold.woff2` and `Italic.woff2`, copied from Pixl's live site at `https://pixl.hackclub.com/fonts/phantom-sans/`; the live Pixl page at `https://pixl.hackclub.com/` exposes a Phantom Sans font control. The files are served locally only when the optional preference is enabled. The pinned Pixl repository's MIT license is recorded above, but this record does not establish that the license covers these live WOFF2 assets. No separate permission for these font files is recorded in this repository. Preserve this distinction when attributing or reusing the font.

## Public Docs navigation audit — 2026-10-07

Pixl at the recorded `8141b992e92e05583246fd914c63a101100f6fe4` MIT pin supplies navigation references in `apps/web-shell/app/docs/docs-shell.tsx`, `apps/web-shell/app/docs/docs.css`, `apps/web-shell/app/docs/[slug]/doc-toc.tsx`, `apps/web-shell/lib/docs.ts`, and `packages/docs-engine/src/markdown.ts`.

**ADAPT:** left alignment, grouped directory and current-heading indication. **REIMPLEMENT:** safe React Markdown, internal-pane anchors/search and LOADOUT topics. **REFERENCE ONLY:** Pixl content/tutorial organization. **IGNORE:** Pixl-specific economy, restoration and theme/config machinery. Code is independently implemented for LOADOUT's contract; existing MIT notices remain. No Template/Stardance code or media is adopted.

## Cursor packs and Pixl prize photos — 2026-10-14

Four cursor packs were kept in `assets/inbox/cursors/` as unapproved candidates until the unused packs were removed on 2026-10-20; the full licence and provenance table is in `assets/archive/cursor-packs/README.md`. Kenney's Cursor Pixel Pack (CC0 1.0, licence file included) and Gabl's Simple Pixel Cursors (CC0 1.0, licence file included, with a request not to use the art to feed AI models) are confirmed by their files. Megabyte Games' Mouse Cursor Pack and KabGames' 8x8 cursors are CC0 only according to their itch.io listings; the archives hold no licence file, so they stay unverified. No file from them is served by the site. Any future use is recorded here with its exact source and path.

Pixl prize photos and other Pixl material: permission recorded 2026-10-14. The Pixl owner told the LOADOUT owner in Slack that LOADOUT has full permission to use anything from Pixl whenever it wants, and that everything in Pixl is under the MIT licence. The LOADOUT owner relayed this message; the Pixl owner's name and the Slack message link are to be added here by the LOADOUT owner. Conditions that follow from MIT: keep Pixl's copyright and licence notice (`references/pixl/LICENSE`, retained in the top-level `LICENSE`) and record the exact source path of every copied file. Each photo added to the site is listed here with its Pixl path.

The homepage cursors (`apps/landing/public/loadout/cursors/`) are tiles 0168 (arrow), 0157 (hand), 0138 (open hand), 0139 (fist), 0175 (flat hand, for petting the mole) and 0178 (thumb and finger hand, for pinching it) of Kenney's Cursor Pixel Pack, plus a small pink heart and a shaking fist drawn in the generator's source folder, and a thumbs up and a stop hand that an image model drew (shrunk onto the 16 by 16 grid and tidied; original to LOADOUT), recoloured to LOADOUT's ink outline and theme fill. The pack is CC0 1.0 (`assets/editable/cursors/source/kenney-LICENSE.txt`; credit to Kenney, www.kenney.nl, is optional and given here). `assets/editable/cursors/make-cursors.js` produces the PNGs from the source tiles.

Pixl prize photos on the homepage belt (2026-10-14), copied from `references/pixl/apps/pixl-dashboard/public/shop/` at commit `8141b992e92e05583246fd914c63a101100f6fe4` (the path is corrected below), under the permission and MIT licence described above, to `apps/landing/public/loadout/prizes/` without changes: `framework-16.webp`, `esp32.webp`, `rpi.webp`, `soldering-iron.webp`, `samsung-t7-ssd.webp`, `a1-mini.webp`, `domain-grant.webp` and `centauri-carbon.webp`. They show products by other companies as examples. Pixl's MIT notice stays in `LICENSE`.

The mole mascot (`apps/landing/public/loadout/mole/`, 2026-10-15) is AI-generated art: sprite sheets made with an image model (GPT) from the prompts recorded in `assets/editable/mole/PROMPTS.md`, then cleaned, recoloured to one shared palette and packed into atlases by the scripts in `assets/editable/mole/`. It is original to LOADOUT and copies no existing character. The hearts, sweat drop, stars and similar symbols are generic shapes drawn by the same model. A hand-drawn touch-up in Aseprite is recommended before the mole becomes the program's main mascot.

## Pixl platform shell port — 2026-10-20

The preview was removed from the repository on 2026-10-20. This section and its file table remain as the attribution record for the code that existed.

The first participant-platform shell (`apps/platform`, merged in PR #134, removed 2026-10-20) adapted Pixl's participant shell. Source: `references/pixl/apps/web-shell/app/(shell)/` and `references/pixl/apps/web-shell/app/globals.css` at commit `8141b992e92e05583246fd914c63a101100f6fe4`. The exact notice, from `references/pixl/LICENSE`, applies to these files and stays with them:

```text
MIT License

Copyright (c) 2026 Pixl

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Adapted files (each needs a one-line header comment pointing here; check this in review):

| LOADOUT file | Pixl source | What was kept | What changed |
|---|---|---|---|
| `apps/platform/components/shell/nav-data.ts` | `app/(shell)/nav-data.ts` | Group and item data shape; the four-slug mobile dock list | New groups and 23 items; status, purpose, policy and source fields; Report removed |
| `apps/platform/components/shell/icons.tsx` | `app/(shell)/nav-data.ts` (`ICONS`, `MORE_ICON`, `PALETTE_ICON`) | Whole-pixel rect geometry on a 16 by 16 grid for shared tabs | Rendered as React SVG, not HTML strings; original LOADOUT icons for the other tabs |
| `apps/platform/components/shell/shell-nav.tsx` | `app/(shell)/shell-nav.tsx` | Sidebar, dock and MORE sheet structure; active-route matching | Game links and currency chips removed; accessibility and focus behaviour added |
| `apps/platform/components/shell/top-rail.tsx`, `theme-toggle.tsx` | `app/(shell)/shell-nav.tsx` (top rail, theme picker) | Top rail position and theme control idea | Currency chips removed; one toggle on `loadout-theme` |
| `apps/platform/components/shell/gate.tsx` | `app/(shell)/gate.tsx` | A centred signed-out card | No splash image, no login link, no URL handoff |
| `apps/platform/app/(participant)/layout.tsx` | `app/(shell)/layout.tsx` | Shell wrapper around the page | No session, wallet or event reads |
| `apps/platform/app/globals.css` | `app/globals.css` (shell rules) | Shell geometry: 260px sidebar, 54px rail, bottom dock and sheet at 900px | LOADOUT tokens, fonts and shadows replace Pixl's; accessibility rules added |

`apps/platform/app/layout.tsx` and `app/page.tsx` are reimplemented from the same Pixl files and carry no Pixl text beyond the redirect idea. The full path-level map, including everything read and not copied, is in pixl-platform-port-map.md (removed; see git history). Check the PR diff for the final file list; the table above must match it.

Not copied: Pixl's session, login, token handoff and server-API files, its Docs engine, its forms, its staff dashboard, `apps/pixorpheus`, and all Pixl art, fonts and brand assets.

## Platform preview pages — 2026-10-20

By owner instruction on 2026-10-20 every internal tab of `apps/platform` was a working preview feature on labelled sample data (see `DECISIONS.md`). The pages were under `apps/platform/components/pages/`. Each folder had a `SOURCES.md` (removed with the preview; see git history) with the same facts as this section. No source text, markup, CSS, copy or art from any reference was pasted; the rules and flows were rewritten in React and TypeScript against LOADOUT's plans and tokens. The adapted-files table in the shell section above is unchanged.

Suggested attribution lines, one per reference. Reuse of Stardance and Stasis rests on the owner-stated permission (2026-10-20, evidence pending). Pixl is MIT and its notice, reproduced in the shell section above, stays with it.

| Reference | What was read | Used for | Basis |
|---|---|---|---|
| Pixl `apps/game/web/shop/index.html` | Search, sort menu, affordable and price filters, category chips, saved toggle, locked-item display, afford indicator | Behaviour of `gear/` Shop and Wishlist | MIT, Copyright (c) 2026 Pixl. Behaviour only |
| Pixl `apps/game/web/collectibles/index.html` | Grid with progress toward an unlock and an owned state | Behaviour of `gear/` Collectibles | MIT. Behaviour only |
| Pixl `apps/game/web/refers/index.html` | Code card with copy buttons, stat tiles, "got a code" form | Behaviour of `gear/` Referrals | MIT. Behaviour only |
| Pixl `apps/game/web/calc/index.html` | Hours input beside a result card | Layout idea of `gear/` Ore calculator | MIT. Behaviour only |
| Pixl `apps/game/web/ideas/index.html` | Newest and top-voted orders, one upvote per person, compose box | Behaviour of `community-a/` Ideas | MIT. Behaviour only |
| Pixl `apps/game/web/explore/projects/index.html` | Project board linking to a detail page | Behaviour of `community-a/` Explore (detail view kept in the URL hash) | MIT. Behaviour only |
| Pixl `apps/game/web/show-n-tell/index.html` | Showcase entries ordered by votes | Behaviour of `community-a/` Show & Tell | MIT. Behaviour only |
| Pixl `apps/game/web/projects-ship-checklist.test.ts` | A live ship checklist that turns on tracker hours | Idea behind `build/logic/ship.ts` | MIT. Idea only |
| Pixl vault "GOALS" page (`apps/game/web/vault/`) | A shared community goal meter | Idea behind the Community Era meter in `community-b/` | MIT. Idea only, nothing copied |
| Stardance `app/models/post/ship_event/payouts.rb` | First N ordered votes, per-category median, mean of medians, midrank percentile, a curve of the form `low + (high - low) x percentile^exponent` | Method in `build/logic/scoring.ts` and `constants.ts`. LOADOUT's exponent, range, cohort and four categories are different | Owner-stated permission, evidence pending. Structure only, no code |
| Stardance `app/models/mission.rb`, `mission/step.rb`, `mission/prerequisite.rb`, `mission/submission.rb` | Mission shape: difficulty, minutes, hardware flag, ordered steps, prerequisite links, submission states | `build/logic/missions.ts` and `content.ts`. Renamed and simplified; no prizes, unlocks or payouts | Owner-stated permission, evidence pending. Structure only, no code |
| Stardance `app/components/discover_rail/streak_widget.rb`, `streak_badge_component.rb` | Consulted for the idea of a streak count | Nothing reused. LOADOUT's streak is weekly with no daily roll or claim | Owner-stated permission. Not used |
| Stasis `lib/certificates.ts`, `app/api/certificate/verify/route.ts`, `app/certificate/page.tsx` | Code typed back by hand and normalised, looked up among issued certificates, answer shows only name and date | `community-b/logic/certificate.ts` and `events-parts.tsx`, rewritten without Airtable or a server | Owner-stated permission (also the 2026-10-11 Stasis reply above), evidence pending. Idea only, no code |

Suggested attribution wording for the project README or credits, once the owner approves it: "The platform preview pages were written for LOADOUT. Their behaviour was informed by reading Hack Club Pixl (MIT, Copyright (c) 2026 Pixl), Hack Club Stardance and Hack Club Stasis, with permission stated by the LOADOUT owner. No source text from those projects is included."

The Hub pages (`hub/`: Overview, Profile, Achievements, Notifications, Account) opened no reference source. They were written from the plans and the port map rows for Pixl `dashboard`, `account` and `routes/notifications.ts`. The pinned submodules were not checked out in the `platform-shell` worktree. Stasis lab, inventory, NFC and printer features are not implemented.

LOADOUT's own assets: 28 sprites (PNG, 32 by 32) were copied from `apps/landing/public/loadout/sprites/` to `apps/platform/public/loadout/sprites/`: board, builder, cap, check, cloud, code, cpu, document, domain, equipment-box, flask, gear, gift, globe, hoodie, laptop, layers, list, ore, people, requisition-i, requisition-ii, requisition-master, storage, terminal, ticket, wrench and xp-star. They are original to LOADOUT, not third-party, and carry no attribution duty. The Pixl art, fonts and brand in the exclusions below are not used.

## Pixl licence exceptions — 2026-10-20

The 2026-10-14 entry above records that the Pixl owner said everything in Pixl is under the MIT licence. The repository itself shows exceptions, which the earlier text and `source-bases.md` (merged into `reference-audits.md`) did not list:

- `apps/pixorpheus` is licensed GNU AGPL-3.0 (`apps/pixorpheus/LICENSE`). Its source is excluded from LOADOUT. See the [second-stage bot record](#slack-bot-second-stage-2026-12-07) for the behaviour work.
- Third-party or purchased art, product photos, brand assets and fonts (including Phantom Sans and the other fonts Pixl serves) are not covered by the MIT text. They stay excluded unless the owner confirms that the permission below covers them. The eight prize photos already on the homepage belt and the Phantom Sans files are recorded under their own dated entries in this file.
- Pixl's brand (name, logo, boot splash, colours and cursor art) is not carried over to LOADOUT's platform shell.

Open question for the owner: does the permission cover these non-MIT assets? Until answered, the exclusion stands.

Path correction: the 2026-10-14 prize photo entry above cites `references/pixl/apps/pixl-dashboard/public/shop/`. That path does not exist at the recorded pin. Pixl's shop product images are under `apps/landing/public/shop/` (for example `framework-16.webp`). The entry is kept as written; use the corrected path when re-checking the source.

## Reuse permission statement — 2026-10-20

Owner statement, recorded as stated and not verified: the repository owner says they have obtained permission from all the reference owners to reuse their material. Scope: all four references (Pixl, Stardance, Stasis and the YSWS Template), code and design, for LOADOUT. Stated on 2026-10-20.

Effect on this record:

- Where earlier entries say a reference has "no reuse basis", "reference-only" or "no identified licence", the working basis is now this owner statement, with evidence pending. Copied files must still be logged in the Pixl port map (removed from the repository; see git history) or the landing record with their source path and SHA, and any notice they carry must be kept.
- Pixl stays MIT with the exceptions listed above. The statement does not widen them until the owner confirms it covers the non-MIT assets.
- Product decisions in `DECISIONS.md` still stand. Permission to copy does not mean LOADOUT adopts the other project's rules, currency, copy or branding.

**TODO (owner):** attach or link the written grants. Record who granted permission for each of the four references, when, and where the message or file can be found (channel, thread link or document). Do not paraphrase from memory. Until this is done the statement is an unsupported claim and the evidence is pending. The 2026-10-11 Stasis entry (an informal reply from Hack Club) and the 2026-10-14 Pixl entry (a Slack message) are the only grants quoted so far, and both still need the sender, date and link.

## Shop catalog photos — 2026-11-01

The Shop tab (`apps/landing/lib/platform/shop.ts`, `app/(platform)/dashboard/(shell)/shop/`) lists proposed items. Their photos come from two places. Pixl's product photos are covered by the permission quoted in the 2026-10-14 entry above; on 2026-11-01 the LOADOUT owner also said in chat that they hold permission to use the pictures from the reference repositories (Pixl and the others), which answers the open question in "Pixl licence exceptions" for these files. The written grant is still the owner's TODO in "Reuse permission statement".

**From Pixl** (`references/pixl/apps/landing/public/shop/`, pinned commit `8141b992e92e05583246fd914c63a101100f6fe4`, copied unchanged to `apps/landing/public/loadout/prizes/`): `flipper.webp`, `screwdriver.webp`, `furycube.webp`, `pcb.webp`, `arduino.webp`, `logitech-mx-master-3s-nobg.webp`, and the two pixel-art icons `gpu-grant.webp` and `hosting-grant.webp`. They show products by other companies as examples. Pixl's own origin for `pcb.webp` is not recorded and the photo may be a Wikimedia Commons image whose credit we do not have; replace it with a photo whose licence is known before launch. The same applies to the product photos in general: they are other companies' product images, used as examples of what an item looks like.

**From Wikimedia Commons**, each downloaded on 2026-11-01 as a resized copy (no crop or other edit) into `apps/landing/public/loadout/prizes/`, with the photographer credited on the item page (`credit` in `shop.ts`):

| File | Commons page | Author | Licence |
| --- | --- | --- | --- |
| `pico-w.jpg` | File:RPI_PICO_W_1.jpg | SparkFun Electronics | CC BY 2.0 |
| `tang-nano-fpga.jpg` | File:Sipeed_Tang_Nano_9K_FPGA.jpg | Popolon | CC0 1.0 |
| `usb-logic-analyzer.jpg` | File:8_Channel_USB_logic_analyzer_(5172098012).jpg | Dilshan Jayakody | CC BY-SA 2.0 |
| `oscilloscope.jpg` | File:RIGOL_DS1054Z_Digital_Storage_Oscilloscope.jpg | Draconichiaro | CC BY-SA 4.0 |
| `yubikey.png` | File:YubiKey_5_NFC.png | FelixLadd | CC BY-SA 4.0 |
| `mini-pc.jpg` | File:Intel_NUC_Mini_PC.jpg | Project Kei | CC BY-SA 4.0 |

Page URLs are `https://commons.wikimedia.org/wiki/` plus the file name. The share-alike licences apply to those photos only, not to the rest of the site. The conference grant (`conference-grant`) uses LOADOUT's own sprites.

## Shop catalog photos, second round — 2026-11-01

The proposed shop catalog grew to 69 items (`apps/landing/lib/platform/shop.ts`) and the owner asked for real pictures instead of icons. Same basis as the entry above: Pixl photos under the 2026-10-14 permission and the owner's statement of 2026-11-01, Commons photos under their own open licences with a credit on the item page.

**More from Pixl** (`references/pixl/apps/landing/public/shop/`, pinned commit `8141b992e92e05583246fd914c63a101100f6fe4`, copied unchanged to `apps/landing/public/loadout/prizes/`): `aseprite.webp`, `google-play.webp`, `cpu-grant.webp`, `ram-grant.webp` (pixel-art icons), `framework-13.webp` and `ender3-v3.webp`. Pixl's logo-only images (the Anthropic wordmark, the Apple logo and the PICO-8 wordmark), its `hardware-grant.webp` banner (it carries other companies' logos) and its Tamagotchi photo were left out on purpose.

**More from Wikimedia Commons**, downloaded on 2026-11-01 as resized copies (no crop or other edit), each credited on its item page. Page URLs are `https://commons.wikimedia.org/wiki/` plus the file name.

| File in `prizes/` | Commons file | Author | Licence |
| --- | --- | --- | --- |
| `pi-zero-2-w.jpg` | File:Raspberry_Pi_Zero_2_W.jpg | Laserlicht | CC BY-SA 4.0 |
| `breadboard.jpg` | File:400_points_breadboard.jpg | oomlout | CC BY-SA 2.0 |
| `eink-module.jpg` | File:Monokroomne_e-paberi_moodul_suurusega_122x250_pikslit.jpg | Tauno Erik | CC BY 4.0 |
| `rtl-sdr.jpg` | File:Rtl-sdr.jpg | Joeceads | CC BY-SA 4.0 |
| `servo.jpg` | File:Tower_Pro_SG90_micro_servo_motor.jpg | Suyash Dwivedi | CC BY-SA 4.0 |
| `multimeter.jpg` | File:UT61D_digital_multimeter_front.jpg | Anselm Schüler | CC BY-SA 4.0 |
| `usb-microscope.jpg` | File:Digital_USB_microscope.jpg | Ravi312 | CC BY-SA 4.0 |
| `pinecil.jpg` | File:Pinecil_USB_C_soldering_iron.jpg | 4300streetcar | CC BY 4.0 |
| `usb-c-dock.jpg` | File:USB-C_dock_front.jpg | Basfluax | CC BY-SA 4.0 |
| `jetson-nano.jpg` | File:NVIDIA_Jetson_Nano_Developer_Kit_(47616885631).jpg | SparkFun Electronics | CC BY 2.0 |
| `calipers.jpg` | File:2020_Suwmiarka_cyfrowa.jpg | Jacek Halicki | CC BY-SA 4.0 |
| `hot-air-station.png` | File:Accta_301_Soldering_Station.png | YuriyTer | CC BY-SA 4.0 |
| `fume-extractor.jpg` | File:BOFA_V250.jpeg | Ivan Albion | CC BY-SA 3.0 |
| `filament.jpg` | File:Crossed_filiment.jpg | SuperBlobMonster | CC BY-SA 3.0 |
| `sensor-kit.jpg` | File:SparkFun_HC-SR04_Ultrasonic-Sensor_13959-01a.jpg | SparkFun Electronics | CC BY 2.0 |
| `network-router.jpg` | File:Ubiquiti_edgerouter_x_router.jpg | Kent Madsen | CC BY 4.0 |
| `nas.jpg` | File:Synology_Disk_Station_DS223J_-_NAS-Server.jpg | DYVER | CC BY-SA 4.0 |
| `thermal-camera.jpg` | File:FLIR_One_Pro_Thermal_Camera_(29349789547).jpg | jcutrer.com | CC BY-SA 2.0 |
| `usb-c-cable.jpg` | File:USB-C_cable_2017_A.jpg | Fructibus | CC0 1.0 |
| `lora-node.png` | File:Meshtastic2.png | Valanagut | CC0 1.0 |

Notes: the thermal camera photo is a picture a FLIR camera took, not the camera; the LoRa photo is a labelled board in German; the filament photo is a hand holding a strand. Replace any of these with a better photo when one is available. Items with no photo yet keep a LOADOUT sprite: the tickets, stays, grants and licences, and the macropad kit, DIY handheld kit, Cardputer, debug probe, bench power supply and portable monitor (no open-licence photo was found for them).

## Shop pictures from the references, background removed — 2026-11-01

The owner asked for the shop to use the references' own pictures first, with every background removed, and said they hold permission to use them. The shop now lives on 59 processed pictures in `apps/landing/public/loadout/shop/` (WebP with transparency, trimmed, at most 800 px). The eight prize photos on the homepage belt stay untouched in `apps/landing/public/loadout/prizes/`. This entry replaces the file names in the two shop-photo entries above: every Pixl or Commons picture listed there that the shop still uses was processed and renamed to `shop/<item picture name>.webp` (for example `pico-w.jpg` became `shop/pico-w.webp`). Three of the pictures listed above are no longer used: the Rigol oscilloscope photo (the Stasis drawing replaced it) and the filament and thermal-camera photos (their cut-outs came out unusable, so those two items use LOADOUT sprites). The Commons photos that are still used keep their credit on the item page.

**New sources**, all copied unchanged first and then processed:

- **Stardance** (`references/stardance` at pinned commit `5b6bfb86462e0edc68592d6985168d09543f00d5`, `app/assets/images/`): `onboarding/prizes/raspberry-pi-5.png`, `onboarding/prizes/framework-laptop.png`, `onboarding/prizes/bambu-a1-mini.png`, `onboarding/prizes/ipad.png`, `onboarding/prizes/meta-quest-3.png`, `landing/prizes/camera.png`, `landing/prizes/mouse.png`, `landing/prizes/switch.png`, `landing/prizes/airpods.png`, `landing/prizes/kindle.avif`, `landing/prizes/amd-rx9060.png`, `landing/prizes/blahaj.png`, `macbook-air.png`, `shop/hardware_build_fund.png` and `landing/weekend/cat-printer.png`. They show products by other companies as examples.
- **Stasis** (`references/stasis/public/`): `bench-power-supply-orange.png` and `oscilloscope-orange.png`, line drawings in Stasis's orange.
- **YSWS template** (`references/ysws-template/frontend/static/images/shop/`): `flight-stipend.webp`.
- **Pixl** (`references/pixl/apps/landing/public/shop/`): `esp32`, `arduino`, `flipper`, `screwdriver`, `furycube`, `domain-grant`, `hosting-grant`, `gpu-grant`, `cpu-grant`, `ram-grant`, `samsung-t7-ssd`, `soldering-iron`, `pcb`, `ender3-v3`, `centauri-carbon`, `framework-13`, `aseprite` and `google-play` (all `.webp`).

**Processing:** the 27 pictures that still had a background (the Commons photos, Pixl's PCB, Framework 13 and the template's flight stipend) were cut out locally with the IMG.LY `@imgly/background-removal-node` 1.4.5 model, run on this machine from a scratch folder outside the repository (nothing was uploaded and none of its code was added to the repo; the library is AGPL-3.0, and the pictures it produced are data, not part of it). Every picture was then trimmed of empty margin, fitted inside 800 px and saved as WebP with `sharp`. Pixl's logo-only images and the Tamagotchi photo were not used.

**Added to the catalog from Stardance's prize list:** a MacBook Air, an AMD Radeon RX 9060 XT graphics card (it replaces the $200 GPU upgrade grant and keeps the Compute LV.8 gate), an iPad, a Meta Quest 3, a Nintendo Switch, AirPods Pro, a Kindle, a compact 4K camera, a mini thermal sticker printer and a Blåhaj plush. All are General items at the full price. Plan 02 (internal plan, no longer in this repo) keeps entertainment, merch and unrelated consumer electronics out of the shop, so the owner's request overrides it for these items; they sit in one block at the end of `shop.ts` and are easy to remove.

## Shop pictures, more from Stardance and the references — 2026-11-01

The owner found some pictures weak and asked for as many as possible from Stardance, including its icons for grants, then the other references. The shop now uses 70 processed pictures (`apps/landing/public/loadout/shop/`), counted by source: Stardance 25, Pixl 20, Wikimedia Commons 21, Stasis 2 and the YSWS template 2. The Commons credits are on the item pages. This entry replaces the picture counts in the entry above.

**Added from Stardance** (`references/stardance/app/assets/images/` at commit `5b6bfb86462e0edc68592d6985168d09543f00d5`): `landing/weekend/keebcard.png` (the macropad), and its pastel icons `icons/book.png`, `icons/calendar.png`, `icons/box.png`, `icons/rocket.png`, `icons/stardust.png`, `icons/paper.png` and `icons/cart.png`, used for the IRL ticket, the nights' stays, the grants, licences and credits. Two of its one-colour UI glyphs, `icons/terminal.svg` and `icons/code.svg`, were drawn in LOADOUT blue (`#4F8BE8`) so they read on both themes.

**Added from the other references:** from the YSWS template, `frontend/static/images/shop/framework.webp` (the Framework 12 convertible); from Pixl, `mac-mini-m6-nobg.webp`, `odyssey-g5.webp` and `retro-handheld.webp`.

**Dropped:** Pixl's `framework-13.webp` (a dark laptop on a hand, a poor cut-out), and the Commons photos of the collage mini PC and the labelled LoRa board. The multimeter and the RTL-SDR cut-outs were cleaned of stray lines and specks.

**Changed in the catalog to match the pictures:** the Framework 13 became a Framework 12 (1,290 Ore), the mini PC a Mac mini (1,410 Ore), the portable monitor a 27-inch QHD monitor (470 Ore) and the DIY handheld kit a retro handheld console (150 Ore, General). Five hardware items still use a LOADOUT sprite because no reference or open picture was usable: the Cardputer, the debug probe, the LoRa node, the filament and the phone thermal camera.

## Shop pictures, owner's corrections — 2026-11-01

The owner reviewed the shop again: official marks for the software items, LOADOUT's own icons for the event and learning items and for the hardware items LOADOUT already has icons for, no Stasis drawings, a real filament photo, and three items removed. The shop now has 75 items and 62 pictures in `apps/landing/public/loadout/shop/`: Stardance 14, Pixl 22, Wikimedia Commons 24 and the YSWS template 2. This entry replaces the counts above.

**Stasis:** its two orange drawings (`bench-power-supply-orange.png`, `oscilloscope-orange.png`) are no longer used. The oscilloscope has the Commons Rigol photo again and the bench power supply has LOADOUT's `psu` icon. Stasis's older pictures (`public/old-cdn`) are KiCad and CAD tutorial screenshots, with no product photos to use.

**Stardance:** no longer used are the calendar, rocket, paper, book, cart and stardust icons, the two blue glyphs, and the Switch, camera and cat printer pictures. Still used: the product shots (Raspberry Pi 5, Framework laptop, Bambu A1 Mini, mouse, MacBook Air, iPad, Quest 3, AirPods, Kindle, Blåhaj, RX 9060), `shop/hardware_build_fund.png`, `landing/weekend/keebcard.png` (the macropad) and `icons/box.png` (the nights' stays).

**Pixl, new:** `api.webp`, `apple-dev.webp` and `mac-mini.webp` (the front view, cut out; the earlier `-nobg` file had stray edges). `api.webp` is the Anthropic wordmark Pixl uses for AI credits and `apple-dev.webp` is the Apple logo; both are one black colour, so the page flips them to white in the dark theme. They are other companies' marks shown to say what the item is.

**Wikimedia Commons, new:** `File:ABS_filament_spool.jpg` (Tatár Lehel, CC BY-SA 3.0, credited on the item page), `File:Visual_Studio_Code_1.35_icon.svg` (Microsoft, public domain) for the code editor item, and `File:PICO-8_logo.png` (Lexaloffle, public domain) for the PICO-8 item. The Rigol photo (`File:RIGOL_DS1054Z_Digital_Storage_Oscilloscope.jpg`, Draconichiaro, CC BY-SA 4.0) is back with its credit. The two public-domain marks carry no credit line; the PICO-8 mark is one pale colour on black, keyed out by brightness, and the page flips it to black in the light theme.

**LOADOUT's own icons** (`apps/landing/public/loadout/sprites/`) now stand for: the conference grant (`people`), the book grant (`cap`), the $10 hosting grant (`cloud`), the cloud database credits (`storage`), the laptop grant (`laptop`), the e-ink module (`eink`), the Cardputer (`cardputer`), the LoRa node (`lora`), the phone thermal camera (`thermal`), the debug probe (`probe`) and the bench power supply (`psu`).

**Removed from the catalog:** the Nintendo Switch, the compact 4K camera and the mini thermal sticker printer.

## Shop pictures, last corrections — 2026-11-01

The two nights' stays and the $10 parts grant were removed (72 items on 60 pictures). The $10 PCB fabrication grant now uses Stardance's `shop/hardware_build_fund.png` (the picture the parts grant had). The USB-C dock uses `File:ALMIGHTY_DOCK_C1.jpg` from Wikimedia Commons (しろうるり, public domain) instead of the StarTech dock photo, which showed a flat slab without ports, and its credit line was updated. Shop pictures are now saved as `<name>.<content hash>.webp`, so a replaced picture can never be shown from the browser's or the image optimiser's cache under an old name. That is why the oscilloscope still showed the old Stasis drawing: the new Rigol photo (`File:RIGOL_DS1054Z_Digital_Storage_Oscilloscope.jpg`, Draconichiaro, CC BY-SA 4.0) had kept the same file name. The unused Pixl `pcb.webp` and the StarTech dock photo are no longer in the shop.

## Reviewer site: copy of Pixl's internal dashboard — 2026-11-15

The reviewer site (`apps/landing/reviewer-dash/` and the review routes in `apps/landing/app/(reviewer)/reviewer/`) is a copy of `references/pixl/apps/internal-dashboard` at commit `1468ba6942b13add1ac50e1319541a033ee1df38` (the port source checkout, not the pinned commit), under Pixl's MIT licence and the owner-stated permission recorded above. Pixl's notice is kept in `apps/landing/reviewer-dash/PIXL-LICENSE.md`. The files are copied by `apps/landing/reviewer-dash/scripts/copy-from-pixl.mjs`, which rewrites the import aliases and prints how each file differs from Pixl's; every hand edit is listed in `apps/landing/reviewer-dash/ADJUSTMENTS.md` and `ADJUSTED.txt`. The data layer, sign-in, session and server actions are LOADOUT's own and run on sample data. Not copied: Phantom Sans and every other font, images and art, `apps/pixorpheus`, the game, pixels and shop code, and anything that needs a key or a network call. The copied code uses `@hackclub/icons` (the Hack Foundation, a three-clause BSD-style licence), `motion`, `d3-scale`, `d3-shape`, `d3-array`, `clsx` and `tailwind-merge` (MIT or ISC).

## Shop catalog photos from Wikimedia Commons, 2026-11-25

Fourteen pictures in `apps/landing/public/loadout/shop/` were added or recut from Wikimedia Commons photos, each credited on its item page. Page URLs are `https://commons.wikimedia.org/wiki/` plus the file name. **Changes made to each photo:** background removed locally with `rembg` (model `isnet-general-use`; MIT tool, run from a scratch folder and not added to the repo), cropped, fitted inside 800 px and saved as WebP. The RTL-SDR picture also drops the loose cap and cable, and the multimeter picture is trimmed to its casing. The share-alike licences apply to these pictures only, including these changed versions, not to the rest of the site.

| Shop file | Commons file | Author | Licence |
| --- | --- | --- | --- |
| `eink-module` | `File:Monokroomne e-paberi moodul suurusega 122x250 pikslit.jpg` | Tauno Erik | CC BY 4.0 |
| `thermal-camera` | `File:FLIR One Pro Thermal Camera (30418521478).jpg` | jcutrer com | CC BY-SA 2.0 |
| `lora-node` | `File:Meshtastic FakeTec node with display P1089966.jpg` | -stk | CC BY-SA 4.0 |
| `bench-psu` | `File:Bench power supply.jpg` | Derrick Parker | CC0 |
| `mini-pc` | `File:Dell OptiPlex 3060 Micro (1).jpg` | Cjp24 | CC BY-SA 4.0 |
| `thinkpad` | `File:ThinkPad T14.jpg` | Edvard10 | CC0 |
| `macbook-neo` | `File:MacBook Neo in Citrus.jpg` | Padgriffin | CC BY 4.0 |
| `security-key` | `File:YubiKey 5C NFC bare frontish.jpg` | Addshore | CC BY-SA 4.0 |
| `serial-kit` | `File:CH341A USB with crocodile clip.jpg` | RAIL P (RAIL.PHOTOGRAPHY) | CC0 |
| `usb-meter` | `File:Yojock USB-Tester 001.jpg` | Marschmensch | CC BY-SA 4.0 |
| `multimeter` | `File:UT61D digital multimeter front.jpg` | Anselm Schüler | CC BY-SA 4.0 |
| `robotics-kit` | `File:Tower Pro SG90 micro servo motor.jpg` | Suyash Dwivedi | CC BY-SA 4.0 |
| `nas` | `File:Synology Disk Station DS223J - NAS-Server.jpg` | DYVER | CC BY-SA 4.0 |
| `rtl-sdr` | `File:Rtl-sdr.jpg` | Joeceads | CC BY-SA 4.0 |

The generic monitor, API credits and PCB grant now use LOADOUT sprites instead of a maker's advert, a company logo and an unrelated collage.

Pixl review queue (29 Nov 2026): the layout of the Review Queue page's pipeline panel (headline count, segmented stage bar with legend, last-24-hour verdicts) follows [the upstream Pixl queue layout](https://github.com/hackclub/pixl/blob/1d486e734b7bc3a867c419a97da0074833ffc55f/apps/pixl-dashboard/app/queue/page.tsx) (MIT, "Copyright (c) 2026 Pixl"). The LOADOUT page is written from scratch in LOADOUT tokens and components, reads LOADOUT's own queue data, and takes no Pixl colours, fonts, art or brand. Earlier material above stays attributed to the commit it was copied at.

## The project creation pencil, 2026-12-05

The pencil that writes a new project's name (a flat SVG pencil and a clipped reveal, in `apps/landing/components/effects/creation/`) is original LOADOUT work. The 3D version of that pencil (`pencil-scene.ts`) is also original LOADOUT work. It uses three.js 0.187.0 (MIT licence, the `three` package), loaded only after a project is created. The owner approved the 3D pencil on 5 December 2026. The design-debt scanner exempts that one file from its ambient-motion rule because the animation loop is finite; the exemption is waiting for the owner's confirmation.

## The Hannes pull request and the Slack bot, 2026-12-06

**What was proposed.** Pull request #189, by fazin-ahamed, proposed a second Slack bot named Hannes (`apps/hannes`, branch `fix/hannes-rebase`, commit `f0b835ef`). Part of it was derived from `apps/pixorpheus` in the Pixl reference, which is AGPL-3.0 (Copyright Gabin); Pixl's MIT licence does not cover that app (see "Pixl" above). LOADOUT's source audit excludes `apps/pixorpheus` ([DECISIONS.md](DECISIONS.md): the Pixl line under the source versions, and "Owner decisions — 2026-10-20", item 1), so the pull request is **not merged**. Several Hannes files also say in their own headers that they were ported from Pixorpheus, and the branch's licence and README text describe an MIT lineage that does not hold for those files. Nothing from that wording is adopted. The pull request is to be closed with a pointer to this entry once the port below has merged.

**First-stage port.** On 2026-12-06 the owner decided to bring the LOADOUT-original work by fazin-ahamed into `apps/bot`. The branch retains Docs retrieval and grounding, the published-facts reader, calculation logic and parts of the chat prompt. The first stage also included a standalone calculator, track advice and commands for recent Docs sources and gaps. Those were removed in `faf7b3e3`. The bot uses its own Slack integration, model gate and site client.

**First-stage rebuild.** The output filter, safeguarding screen, escaping and model-call limits were built from behaviour specs. The safeguarding screen was then removed on 2026-12-08. At this stage the help desk was already in LOADOUT. The second stage below records the additional features and the scope of the final similarity check.

**How the derivation was measured.** The planner compared every file of `apps/hannes/src` at `f0b835ef` with the Pixorpheus tree of the Pixl submodule checkout (76 TypeScript files, 7,768 lines) on 6 December 2026, using three signals, because any one alone misleads:

1. Line overlap: the share of a Hannes file's non-comment lines (at least 25 characters, whitespace-normalised) that occur identically in the same-named Pixorpheus file.
2. Token ratio: `difflib.SequenceMatcher` over the comment-stripped token streams of the two files (1.00 is identical; above about 0.5 is a derivative; 0.25 to 0.5 is lightly adapted or structurally parallel).
3. Eight-token overlap against the whole Pixorpheus tree (catches code moved between files), shared declared identifiers, and the file's own header.

Where the evidence was unclear, a file was classed as derived. Limits: these are text-similarity heuristics, not a legal finding. Line overlap under-counts reformatted copies (`audit.ts` shares 25% of its lines but 92% by tokens), a token ratio says nothing about ideas that were re-expressed, and structure that follows the reference without sharing text (guard order, function names, flow) was judged by reading headers and declarations. The numbers were measured by the planner with scripts that are not in the repository.

**Result for Hannes.** About 21 files (about 3,600 lines) are copies or near-copies, for example `memory/identityFilter.ts` (97% of lines, token ratio 1.00), `tickets/repo.ts` (0.98), `db/pgCompat.ts` (92% of lines, 0.95), `ai/types.ts` (0.95) and `audit.ts` (0.92 by tokens). About 14 more follow the reference's structure, and the output filter, the document HTML reader and the persona code are split between original and derived parts. The files measured as LOADOUT-original (0% to 6% line overlap, no shared declarations of note) are `loadout/*` (about 1,460 lines), the docs retrieval files `docs/{answer,bm25,conflicts,text,store,fetch}` (about 1,350), `ai/{pinned,supplement,synonyms}`, the persona prose and the ship-intake files.

**Earlier screen of the first-stage bot, reported on 2026-12-07.** The check covered 93 new or changed non-test files in `apps/bot` (7,916 lines) and 67 test files against 81 reference files. It reported 0 qualifying lines in the 7,916 non-test lines, down from 8 of 5,815 lines in its first run. The report also recorded zero raw four-line matches in that snapshot. Its exact LOADOUT commit is unrecorded here. These figures describe the first-stage files only. The committed-tree screen below covers the later bot and site changes.

**Exposure to the Hannes source during the port.** The instruction not to open `apps/pixorpheus` did not bar the Hannes branch, whose original parts were being ported. One implementer read the whole of its document HTML reader, a file measured as partly derived, and reports using only the original behaviour. Another ran a search across the Hannes working tree that returned file paths and excerpts. The port is therefore not a strict clean-room rebuild; the screen below measures the committed result.

**Status.** Everything in `apps/bot` is [staging work](../development/staging-posture.md); no live service, and no claim of one, comes with this change.

## Slack bot second stage, 2026-12-07

The second stage implements selected reference behaviour in LOADOUT's existing bot and platform. The [owner decision](DECISIONS.md#owner-decisions--2026-12-07) records what ships in staging and what was left out. Pixorpheus is AGPL-3.0 at Pixl commit `1468ba6942b13add1ac50e1319541a033ee1df38`. LOADOUT's root licence is [MIT](../../LICENSE).

**Exposure and the Docs rewrite.** The people who wrote the behaviour specs for each wave were allowed to read the reference. The specs were meant to carry behaviour only, with no reference code or wording. Implementers were instructed to avoid the reference and the inventory. The coordinator listed the reference's file and command names, saw the results of the shared-string comparison and made small branch fixes. One reviewer read both sides to compare them. The earlier exposure to the partly derived Hannes HTML reader is recorded above. The implementer of `4ccbc83b` rewrote the HTML reader using a behaviour description and the existing tests. That implementer opened neither the reference nor the previous reader.

**Scope and method.** The screen read committed files at `4ccbc83bcbdd8a5a7e45e2207dc6968bd6b63528`. It selected files changed by the branch using the three-dot diff against `origin/main` at `ba5fac1ec61e5bba525d47a24a2a20430a9da3fc` (merge base `14858200cf0200c364265e09e0cd0c0b32cdec91`). Of 397 changed paths, 394 text files and 41,410 lines were scanned after excluding one deleted path and two environment files. The line and token comparisons used 205 source files (21,289 lines) and 176 test files (16,664 lines), against 80 reference source and test files (7,575 lines) under `src/` and `scripts/`. Source counts include changed files in full, including lines present on the base.

- **Exact lines.** Count each line of at least 20 characters after trimming if it falls in a run of at least four raw identical lines. Four of 21,289 source lines qualified (0.019%), including one of 13,476 in the bot and three of 7,813 on the site. All four occur on `origin/main`. They are whitespace normalization in `modules/docs/text.ts` and `bot/qa.ts`, and notification formatting in `notifications.ts`. There were 51 matching raw four-line windows across 42 files, including short lines and overlapping windows. Tests account for 15 windows and zero qualifying lines. Trimming before matching adds six windows and leaves the qualifying count at four.
- **Tokens and structure.** Six-token shingles use set Jaccard similarity against each reference file, with names, strings and numbers normalized and comments removed. The highest bot source scores were 0.200 for the ten-line `modules/docs/fallback.ts` and 0.181 for `modules/chat/steps.ts`. The highest site source score was 0.176 for `app/api/code-host/route.ts`. Six-line bot tests reached 0.659 on test scaffolding. The longest normalized line runs were 15 in bot source (`index.ts` and `modules/chat/prompt.ts`), 29 in site source (`privacy.ts`), and 34 in tests (`safeguard.test.ts`). The long runs match on structure after normalization.
- **Literals and wording.** A syntax-tree check found four shared multi-word string literals and 13 shared regular expressions in TypeScript and JavaScript source, plus two strings and three expressions in tests. The strings are short labels, stock replies or test data. The four source strings already occur on the base. Eight changed Markdown files had zero shared runs of eight words against the reference Markdown and the text of the reference source and scripts. The same eight-word check found no matching sequence inside the compared source or test string literals. Single-word strings were outside the phrase check.

| Docs file under `apps/bot/src/modules/docs/` | Lines | Raw four-line windows | Qualifying lines | Highest six-token similarity | Longest normalized run |
| --- | ---: | ---: | ---: | ---: | ---: |
| `html.ts` | 380 | 2 | 0 | 0.165 | 5 |
| `text.ts` | 124 | 1 | 1 | 0.147 | 4 |
| `httpSource.ts` | 153 | 1 | 0 | 0.158 | 4 |

The prior screen flagged the HTML extraction in `text.ts` and `httpSource.ts`. Re-running the committed comparison at `163a3714be51a3b547be6838e5a061c43e0e96d5` covered 365 text files and 37,574 lines under the same exclusions. It found four qualifying lines out of 18,954 source lines (0.021%), with `text.ts` at 0.185 and `httpSource.ts` at 0.151. The earlier checker reported 378 files and 37,192 lines, with four qualifying lines out of 20,818 source lines (0.019%). Its counts describe a different file set. The new reader tokenizes the page before extracting sections. The shared expression in `html.ts` and `text.ts` collapses whitespace. The one in `httpSource.ts` trims a trailing slash. None of the three shares a multi-word literal. The remaining exact lines, short raw runs and normalized similarities gave no further rewrite candidates on review.

After later readability changes and the wording changes of the same day, the line and token comparison was run again on 7 December 2026. It showed no new qualifying lines; the figures above describe the commits they name.

This is a similarity screen. It cannot establish authorship, rule out derivation or decide licensing. The recorded exposure means this was not a strict clean-room rebuild.

## Slack bot scope reduction, 2026-12-07

Under the [later owner decision](DECISIONS.md#slack-bot-scope-decision--7-december-2026), the staging bot dropped general conversation, unprompted replies, slow-reply progress, chat reactions, chat calculations and stored prompt background. The ported Docs reader and answerer, active answer-cache code, and personal-fact collection and extraction no longer ship. The cut also removed thread mute, the silenced-channel readout, fixed community outbox delivery, and the site-only reviewer resubmission alert and preference.

The safeguarding screen was built then removed on 2026-12-08; the output checks and platform connection remain. The earlier attribution and similarity figures above describe the snapshots that were actually reviewed.

## Slack bot restored features, 2026-12-07

Under the [owner decision](DECISIONS.md#slack-bot-three-features-restored--7-december-2026), Docs answers, the calculators and the track advisor are back, off by default. They are the LOADOUT code from before the cuts, which builds on the LOADOUT-original work by fazin-ahamed recorded above. It was restored from earlier commits of the bot port that were squashed before it merged, so they are not in the history of `main`. No file was taken from the reference or from the #189 branch for this change.

**Screen.** The same line and token comparison was run on the changed files of the working tree on top of `11b0da20062289a1a3a3dc2f99f8d194582eee92`, against 80 reference source and test files (7,575 lines) at Pixl commit `1468ba6942b13add1ac50e1319541a033ee1df38`. It covered 71 source files (7,548 lines) and 52 test files (3,922 lines). No line met the exact-line rule (at least 20 characters in a run of four raw identical lines). The highest six-token similarity was 0.146 for source (`modules/program/index.ts`) and 0.628 for a six-line test (`modules/docs/synonyms.test.ts`). The longest normalized run in source was 16 lines (`index.ts`). Source shares three short strings with the reference: a digit pattern, a button label and a configurable reply. The changed Markdown files had no shared run of eight words with the reference.

A first run flagged the whitespace normalization in `modules/docs/text.ts` and the site's `bot/qa.ts`, the same lines the second-stage screen listed. Both functions were rewritten to collect runs of letters and digits, and gave the same output as before on 600,000 generated inputs. The run above is after that change. Later readability changes to `modules/docs/grounding.ts` and `text.ts` were screened again and added no qualifying lines; the figures here describe the tree before them.

The limits stated for the second-stage screen apply here too: it cannot establish authorship, rule out derivation or decide licensing, and this was not a strict clean-room rebuild.

## Slack bot Pixorpheus parity, 2026-12-21

Under the [request recorded in DECISIONS.md](DECISIONS.md#slack-bot-pixorpheus-parity--requested-21-december-2026), the bot was changed to work the way Pixl's bot does: Socket Mode, its own tables in the shared database, conversation with joining in and learning, and every feature on by default. `apps/pixorpheus` is AGPL-3.0 and excluded, so the change was built from the behaviour its README describes (Pixl commit `16faa46ba6afb9c08aff632b1b054ec823dee67a`), and no Pixorpheus source file was opened. The prompts, rules and thresholds are LOADOUT's own; the 45% join-in rate, the 1.5 and 8 second pauses and the 100-fact cap are numbers the README states. The database rules repeat the site's own LOADOUT code in `apps/landing/lib/platform/bot/`.

**Screen.** A line comparison of the 46 changed and new TypeScript files (6,314 lines) against the 87 source files of `apps/pixorpheus/src` at that commit found two runs of four identical lines, both the generic `} catch { return …; } }` ending of a function (one of them already on `main` in `config.ts`). As with the earlier screens, this cannot establish authorship or decide licensing.

## Slack bot remaining Pixorpheus features, 2026-12-22

Under the [request recorded in DECISIONS.md](DECISIONS.md#slack-bot-remaining-pixorpheus-features--requested-22-december-2026), three features were added from the behaviour Pixorpheus's README describes (Pixl commit `16faa46ba6afb9c08aff632b1b054ec823dee67a`): a link to a similar solved help desk thread, an emoji reaction on a conversation reply, and a random fact command. `apps/pixorpheus` is AGPL-3.0 and excluded, and no Pixorpheus source file was opened. The emoji list, prompts and wording are LOADOUT's own.

**Screen.** A line comparison of the 19 changed and new TypeScript files (3,257 lines) against the 87 source files of `apps/pixorpheus/src` at that commit found one run of four identical lines, the generic `} catch { return []; } }` ending of a function in a file this change touched but did not add that ending to. As with the earlier screens, this cannot establish authorship or decide licensing.

## Review desk evidence from GitHub, and flag ideas from Ari, 2026-12-21

`apps/landing/reviewer-dash/lib/commits.ts` reads a real ship's commits, one commit's diff and its README from GitHub. The GitHub commit list, the diff reader, the token retry and the AI-signature patterns are ported from Pixl's `apps/internal-dashboard/lib/commits.ts` (`fetchGithub`, `ghFetch`, `fetchCommitDiff`, `AI_MESSAGE_RX`, `AI_AUTHOR_RX`) at the reference checkout, under Pixl's MIT licence; the Co-authored-by names, the GitHub-only rule and the caching are LOADOUT's.

The evidence flags in `apps/landing/lib/platform/fraud/evidence-flags.ts`, the reviewer's "Re-run the evidence" and per-flag dismissal take their idea from Hack Club's Ari (`hackclub/ari`, its `FlagKind`, `Flag.dismissedAt` and evidence re-capture). Ari publishes no licence file, so nothing was copied: the kinds, rules, thresholds, words and code are LOADOUT's own.

## Review fields and per-person hours, ideas from Ari, 2026-12-21

Owner-defined review questions (`apps/landing/lib/platform/review-fields.ts`, the Review fields settings tab) and per-person deflation on team ships (`capAuthorMinutes` in `apps/landing/lib/platform/team-credit.ts`) take their idea from Hack Club's Ari (`hackclub/ari`, its custom review fields and per-member hour cuts). Ari publishes no licence file, so nothing was copied: the field types, limits, rules, words and code are LOADOUT's own.

## Slack bot rest of Pixorpheus features, 2026-12-22

Under the [decision recorded in DECISIONS.md](DECISIONS.md#slack-bot-the-rest-of-pixorpheuss-features--decided-22-december-2026), the joke, roast and slang commands, communication-style notes, web search in direct messages, the public welcome, and the last-ship and avatar commands for a mentioned member were added from the behaviour Pixorpheus's README describes (Pixl commit `16faa46ba6afb9c08aff632b1b054ec823dee67a`). `apps/pixorpheus` is AGPL-3.0 and excluded, and no Pixorpheus source file was opened. The prompts, word lists, greetings and limits are LOADOUT's own; the outside services (JokeAPI, Urban Dictionary, Brave Search) are the ones the README names or uses.

**Screen.** A line comparison of the 36 changed and new TypeScript files (5,433 lines) against the 87 source files of `apps/pixorpheus/src` at that commit found two runs of four identical lines, both the generic `} catch { return …; } }` ending of a function, in files this change touched but did not add those endings to. As with the earlier screens, this cannot establish authorship or decide licensing.
